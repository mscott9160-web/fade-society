-- Fixes for reviewing requests and managing barber times.
--
-- 1. Earlier versions named a variable current_role. That is a reserved word in Postgres, so
--    comparisons read the database role instead of the person's role. It is now actor_role.
-- 2. Declining a request left its time closed for good. The provider now chooses whether it
--    stays open, and can reopen or remove a closed time later.
-- 3. A time with a cancelled or declined booking could never be removed. The booking now stays
--    as history without the time.
-- 4. Schedule functions ignored studio_memberships.active.

alter table public.bookings
  alter column availability_slot_id drop not null,
  drop constraint bookings_availability_slot_id_fkey,
  add constraint bookings_availability_slot_id_fkey
    foreign key (availability_slot_id) references public.availability_slots(id) on delete set null;

alter table public.bookings
  add constraint bookings_active_requires_slot
    check (availability_slot_id is not null or status not in ('pending', 'confirmed'));

create or replace function public.can_manage_barber_schedule(p_barber_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.barbers barber
      join public.users actor on actor.id = auth.uid()
     where barber.id = p_barber_id
       and barber.active
       and (
         (actor.role = 'barber' and barber.id = actor.id)
         or (
           actor.role in ('owner', 'admin')
           and exists (
             select 1
               from public.studio_memberships membership
              where membership.studio_id = barber.studio_id
                and membership.user_id = actor.id
                and membership.active
                and membership.membership_role in ('owner', 'admin')
           )
         )
       )
  );
$$;

-- True while a booking still needs the time, or has used it.
create or replace function public.slot_is_booked(p_slot_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.bookings
     where availability_slot_id = p_slot_id
       and status in ('pending', 'confirmed', 'completed', 'no_show')
  );
$$;

drop function public.update_booking_status(uuid, public.booking_status);

create function public.update_booking_status(
  p_booking_id uuid,
  p_status public.booking_status,
  p_keep_time_open boolean default false
)
returns setof public.bookings
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  actor_role public.user_role;
  target_booking public.bookings%rowtype;
  previous_status public.booking_status;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  select role into actor_role from public.users where id = current_user_id;
  if actor_role is null then
    raise exception using errcode = '42501', message = 'Authenticated user profile is required';
  end if;

  select * into target_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Booking not found';
  end if;

  if not public.provider_booking_can_read(p_booking_id, current_user_id) then
    raise exception using errcode = '42501', message = 'You are not authorized to update this booking';
  end if;

  -- A retry of the already-applied target is safe and must not create audit noise.
  if target_booking.status = p_status then
    return next target_booking;
    return;
  end if;

  if p_status in ('confirmed', 'declined') then
    if target_booking.status <> 'pending' then
      raise exception using errcode = '22023', message = 'Only pending bookings can be reviewed';
    end if;
  elsif p_status in ('completed', 'no_show') then
    if target_booking.status <> 'confirmed' then
      raise exception using errcode = '22023', message = 'Only confirmed bookings can be completed or marked no-show';
    end if;
  else
    raise exception using errcode = '22023', message = 'Unsupported provider status transition';
  end if;

  previous_status := target_booking.status;
  update public.bookings
     set status = p_status,
         updated_at = now()
   where id = target_booking.id
  returning * into target_booking;

  if p_status = 'declined' and coalesce(p_keep_time_open, false) then
    update public.availability_slots
       set available = true
     where id = target_booking.availability_slot_id;
  end if;

  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (
    current_user_id,
    'booking_status_updated',
    'booking',
    target_booking.id,
    jsonb_build_object('previous_status', previous_status, 'status', target_booking.status)
      || case
           when p_status = 'declined'
             then jsonb_build_object('kept_time_open', coalesce(p_keep_time_open, false))
           else '{}'::jsonb
         end
  );

  return next target_booking;
end;
$$;

-- The result gains a booked column, so the app can tell a booked time from a closed one.
drop function public.list_provider_availability(uuid, timestamptz, timestamptz);

create function public.list_provider_availability(
  p_barber_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  id uuid,
  barber_id uuid,
  starts_at timestamptz,
  ends_at timestamptz,
  available boolean,
  booked boolean
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if p_from is null or p_to is null or p_from >= p_to then
    raise exception using errcode = '22023', message = 'Invalid availability range';
  end if;
  if not public.can_manage_barber_schedule(p_barber_id) then
    raise exception using errcode = '42501', message = 'You are not authorized to view this schedule';
  end if;
  return query
    select slot.id, slot.barber_id, slot.starts_at, slot.ends_at, slot.available,
           public.slot_is_booked(slot.id)
      from public.availability_slots slot
     where slot.barber_id = p_barber_id
       and slot.starts_at >= p_from
       and slot.starts_at < p_to
     order by slot.starts_at;
end;
$$;

create or replace function public.add_provider_availability(
  p_barber_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns setof public.availability_slots
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  created_slot public.availability_slots%rowtype;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if p_starts_at is null or p_ends_at is null or p_starts_at >= p_ends_at then
    raise exception using errcode = '22023', message = 'Invalid availability interval';
  end if;
  if p_starts_at <= now() then
    raise exception using errcode = '22023', message = 'Availability must be in the future';
  end if;
  if not public.can_manage_barber_schedule(p_barber_id) then
    raise exception using errcode = '42501', message = 'You are not authorized to edit this schedule';
  end if;

  insert into public.availability_slots (barber_id, starts_at, ends_at, available)
  values (p_barber_id, p_starts_at, p_ends_at, true)
  returning * into created_slot;

  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (auth.uid(), 'provider_availability_added', 'availability_slot', created_slot.id,
    jsonb_build_object('barber_id', p_barber_id, 'starts_at', p_starts_at, 'ends_at', p_ends_at));
  return next created_slot;
exception when exclusion_violation or unique_violation then
  raise exception using errcode = '23P01', message = 'Availability intervals cannot overlap';
end;
$$;

create or replace function public.remove_provider_availability(p_slot_id uuid)
returns setof public.availability_slots
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_slot public.availability_slots%rowtype;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  select * into target_slot from public.availability_slots where id = p_slot_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Availability slot not found';
  end if;
  if not public.can_manage_barber_schedule(target_slot.barber_id) then
    raise exception using errcode = '42501', message = 'You are not authorized to edit this schedule';
  end if;
  if target_slot.starts_at <= now() then
    raise exception using errcode = '22023', message = 'Only future availability can be removed';
  end if;
  if public.slot_is_booked(target_slot.id) then
    raise exception using errcode = '22023', message = 'Booked slots cannot be removed';
  end if;

  delete from public.availability_slots where id = target_slot.id;

  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (auth.uid(), 'provider_availability_removed', 'availability_slot', target_slot.id,
    jsonb_build_object('barber_id', target_slot.barber_id, 'starts_at', target_slot.starts_at, 'ends_at', target_slot.ends_at));
  return next target_slot;
end;
$$;

create function public.reopen_provider_availability(p_slot_id uuid)
returns setof public.availability_slots
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_slot public.availability_slots%rowtype;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  select * into target_slot from public.availability_slots where id = p_slot_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Availability slot not found';
  end if;
  if not public.can_manage_barber_schedule(target_slot.barber_id) then
    raise exception using errcode = '42501', message = 'You are not authorized to edit this schedule';
  end if;
  if target_slot.starts_at <= now() then
    raise exception using errcode = '22023', message = 'Only future availability can be reopened';
  end if;
  if public.slot_is_booked(target_slot.id) then
    raise exception using errcode = '22023', message = 'Booked slots cannot be reopened';
  end if;

  if not target_slot.available then
    update public.availability_slots
       set available = true
     where id = target_slot.id
    returning * into target_slot;
    insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
    values (auth.uid(), 'provider_availability_reopened', 'availability_slot', target_slot.id,
      jsonb_build_object('barber_id', target_slot.barber_id, 'starts_at', target_slot.starts_at, 'ends_at', target_slot.ends_at));
  end if;
  return next target_slot;
end;
$$;

-- Helpers are for the functions above, which run as their owner. Supabase grants new functions
-- to anon and authenticated by default, so revoke those by name.
revoke all on function public.can_manage_barber_schedule(uuid) from public, anon, authenticated;
revoke all on function public.slot_is_booked(uuid) from public, anon, authenticated;
revoke all on function public.provider_booking_can_read(uuid, uuid) from public, anon, authenticated;

revoke all on function public.update_booking_status(uuid, public.booking_status, boolean) from public, anon;
revoke all on function public.list_provider_availability(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.reopen_provider_availability(uuid) from public, anon;
grant execute on function public.update_booking_status(uuid, public.booking_status, boolean) to authenticated;
grant execute on function public.list_provider_availability(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.reopen_provider_availability(uuid) to authenticated;
