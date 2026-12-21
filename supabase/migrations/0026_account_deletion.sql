-- Account deletion, required by the App Store and Google Play.
--
-- delete_my_account() removes the signed-in person's account and personal data:
-- * Upcoming appointments they booked are cancelled and their times freed for others.
-- * Conversations they were in are deleted, with every message in them.
-- * Past appointments stay for the shop's records, without the person: the client shows as
--   "Deleted client", a barber as "Former barber".
-- * Their profile, sign-in, shop memberships, weekly hours and audit trail links are removed.
--
-- It refuses, changing nothing, when:
-- * a barber still has upcoming appointments with clients (cancel or finish those first), or
-- * they are the last active owner of a shop that has other members (hand it over first).

-- Past appointments may outlive the people in them.
alter table public.bookings
  alter column customer_id drop not null,
  drop constraint bookings_customer_id_fkey,
  add constraint bookings_customer_id_fkey
    foreign key (customer_id) references public.users(id) on delete set null,
  alter column barber_id drop not null,
  drop constraint bookings_barber_id_fkey,
  add constraint bookings_barber_id_fkey
    foreign key (barber_id) references public.barbers(id) on delete set null;

-- The audit trail keeps what happened, not who.
alter table public.audit_events
  drop constraint if exists audit_events_actor_id_fkey,
  add constraint audit_events_actor_id_fkey
    foreign key (actor_id) references public.users(id) on delete set null;

-- Same as 0019, but past appointments with a deleted person stay listed.
create or replace function public.list_provider_bookings()
returns table (
  id uuid, customer_id uuid, service_id uuid, barber_id uuid, studio_id uuid,
  starts_at timestamptz, price_cents integer, status public.booking_status,
  confirmation_code text, service_name text, customer_name text, barber_name text, studio_name text
)
language sql stable security definer set search_path = public, extensions, pg_temp
as $$
  select booking.id, booking.customer_id, booking.service_id, booking.barber_id, booking.studio_id,
    booking.starts_at, booking.price_cents, booking.status, booking.confirmation_code,
    service.name, coalesce(customer.display_name, 'Deleted client'),
    coalesce(barber_user.display_name, 'Former barber'), studio.name
  from public.bookings booking
  join public.users actor on actor.id = auth.uid()
  join public.services service on service.id = booking.service_id
  left join public.users customer on customer.id = booking.customer_id
  left join public.users barber_user on barber_user.id = booking.barber_id
  join public.studios studio on studio.id = booking.studio_id
  where (
    (actor.role = 'barber' and booking.barber_id = auth.uid())
    or (actor.role in ('owner', 'admin') and exists (
      select 1 from public.studio_memberships membership
      where membership.studio_id = booking.studio_id
        and membership.user_id = auth.uid()
        and membership.active
        and membership.membership_role in ('owner', 'admin')
    ))
  )
  order by booking.starts_at;
$$;

create or replace function public.get_provider_booking(p_booking_id uuid)
returns table (
  id uuid, customer_id uuid, service_id uuid, barber_id uuid, studio_id uuid,
  starts_at timestamptz, price_cents integer, status public.booking_status,
  confirmation_code text, service_name text, customer_name text, barber_name text, studio_name text
)
language sql stable security definer set search_path = public, extensions, pg_temp
as $$
  select booking.id, booking.customer_id, booking.service_id, booking.barber_id, booking.studio_id,
    booking.starts_at, booking.price_cents, booking.status, booking.confirmation_code,
    service.name, coalesce(customer.display_name, 'Deleted client'),
    coalesce(barber_user.display_name, 'Former barber'), studio.name
  from public.bookings booking
  join public.services service on service.id = booking.service_id
  left join public.users customer on customer.id = booking.customer_id
  left join public.users barber_user on barber_user.id = booking.barber_id
  join public.studios studio on studio.id = booking.studio_id
  where booking.id = p_booking_id
    and public.provider_booking_can_read(p_booking_id, auth.uid());
$$;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  me uuid := auth.uid();
  upcoming record;
begin
  if me is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  -- One deletion at a time per person, and no new bookings for them meanwhile.
  perform 1 from public.users where id = me for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Account not found';
  end if;

  if exists (
    select 1 from public.bookings
     where barber_id = me and status in ('pending', 'confirmed') and starts_at > now()
  ) then
    raise exception using errcode = '22023',
      message = 'You still have upcoming appointments with clients. Cancel or finish them before deleting your account.';
  end if;

  if exists (
    select 1
      from public.studio_memberships mine
     where mine.user_id = me
       and mine.active
       and mine.membership_role = 'owner'
       and not exists (
             select 1 from public.studio_memberships other
              where other.studio_id = mine.studio_id and other.user_id <> me
                and other.active and other.membership_role = 'owner')
       and exists (
             select 1 from public.studio_memberships other
              where other.studio_id = mine.studio_id and other.user_id <> me and other.active)
  ) then
    raise exception using errcode = '22023',
      message = 'You are the only owner of a shop with other members. Make someone else an owner before deleting your account.';
  end if;

  -- Free the times of upcoming appointments they booked, so others can take them.
  for upcoming in
    select id, availability_slot_id from public.bookings
     where customer_id = me and status in ('pending', 'confirmed') and starts_at > now()
     for update
  loop
    update public.bookings set status = 'cancelled', updated_at = now() where id = upcoming.id;
    perform public.release_slot(upcoming.availability_slot_id);
  end loop;

  -- Retry keys point at messages without cascading, so they go first.
  delete from public.message_idempotency_keys key
   using public.messages message, public.conversation_members member
   where key.message_id = message.id
     and member.conversation_id = message.conversation_id
     and member.user_id = me;
  delete from public.conversations c
   where exists (
     select 1 from public.conversation_members member
      where member.conversation_id = c.id and member.user_id = me);

  -- Profile, memberships, keys, barber record and schedule go with the sign-in (cascades).
  -- Bookings and audit events keep their rows with the person removed (set null).
  delete from auth.users where id = me;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
