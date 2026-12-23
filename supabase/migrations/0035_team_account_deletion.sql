-- The team can remove an abusive account with the same clean-up as deleting it in the app.
-- Deleting a user from the dashboard skips that clean-up and fails for anyone who has sent a
-- message (security review, 22 Dec 2026). Run from the SQL editor:
--   select delete_account_as_team('<user id>', 'Why, in a few words');

-- The shared clean-up. p_by_team also cancels the person's upcoming appointments as a barber,
-- instead of refusing, so a barber can be removed without their cooperation.
create or replace function public.erase_account(p_user_id uuid, p_by_team boolean)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  upcoming record;
begin
  -- One deletion at a time per person, and no new bookings for them meanwhile.
  perform 1 from public.users where id = p_user_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'Account not found';
  end if;

  if not p_by_team and exists (
    select 1 from public.bookings
     where barber_id = p_user_id and status in ('pending', 'confirmed') and starts_at > now()
  ) then
    raise exception using errcode = '22023',
      message = 'You still have upcoming appointments with clients. Cancel or finish them before deleting your account.';
  end if;

  if exists (
    select 1
      from public.studio_memberships mine
     where mine.user_id = p_user_id
       and mine.active
       and mine.membership_role = 'owner'
       and not exists (
             select 1 from public.studio_memberships other
              where other.studio_id = mine.studio_id and other.user_id <> p_user_id
                and other.active and other.membership_role = 'owner')
       and exists (
             select 1 from public.studio_memberships other
              where other.studio_id = mine.studio_id and other.user_id <> p_user_id and other.active)
  ) then
    raise exception using errcode = '22023',
      message = case when p_by_team
        then 'This person is the only owner of a shop with other members. Make someone else an owner first.'
        else 'You are the only owner of a shop with other members. Make someone else an owner before deleting your account.'
      end;
  end if;

  -- Free the times of upcoming appointments, so others can take them.
  for upcoming in
    select id, availability_slot_id from public.bookings
     where (customer_id = p_user_id or (p_by_team and barber_id = p_user_id))
       and status in ('pending', 'confirmed') and starts_at > now()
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
     and member.user_id = p_user_id;
  delete from public.conversations c
   where exists (
     select 1 from public.conversation_members member
      where member.conversation_id = c.id and member.user_id = p_user_id);

  -- Profile, memberships, keys, barber record and schedule go with the sign-in (cascades).
  -- Bookings and audit events keep their rows with the person removed (set null).
  delete from auth.users where id = p_user_id;
end;
$$;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  perform public.erase_account(auth.uid(), false);
end;
$$;

create or replace function public.delete_account_as_team(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_reason is null or length(trim(p_reason)) < 5 then
    raise exception using errcode = '22023', message = 'Give a reason of at least 5 characters.';
  end if;
  -- Written first, without the person's id as actor, so it survives the deletion.
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (null, 'account_deleted_by_team', 'user', p_user_id,
          jsonb_build_object('reason', left(trim(p_reason), 300)));
  perform public.erase_account(p_user_id, true);
end;
$$;

revoke all on function public.erase_account(uuid, boolean) from public, anon, authenticated;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
revoke all on function public.delete_account_as_team(uuid, text) from public, anon, authenticated;
grant execute on function public.delete_account_as_team(uuid, text) to service_role;
