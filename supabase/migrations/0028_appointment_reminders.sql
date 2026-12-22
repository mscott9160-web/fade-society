-- Appointment reminders: a phone notification 24 hours and 2 hours before a confirmed
-- appointment, with email as the fallback when the client has no phone signed up.
--
-- * push_tokens holds each phone's Expo push address. People add and remove their own
--   through register_push_token() and unregister_push_token(); nothing else can read them.
-- * users.reminders_enabled lets a client turn reminders off (set_reminders_enabled()).
-- * claim_due_reminders() is called by the send-reminders function every 15 minutes. It
--   records each reminder in booking_reminders before returning it, so no one is reminded
--   twice even if two runs overlap.
-- * forget_push_tokens() removes addresses Expo says no longer work.

alter table public.users
  add column reminders_enabled boolean not null default true;

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.users(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$')
);
create index push_tokens_user on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
-- No policies: only the functions below touch this table.

create table public.booking_reminders (
  booking_id uuid not null references public.bookings(id) on delete cascade,
  kind text not null check (kind in ('day_before', 'two_hours')),
  sent_at timestamptz not null default now(),
  primary key (booking_id, kind)
);
alter table public.booking_reminders enable row level security;

create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to turn on reminders.' using errcode = '28000';
  end if;
  if p_platform is null or p_platform not in ('ios', 'android') then
    raise exception 'Reminders work on iPhone and Android phones.' using errcode = '22023';
  end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$' then
    raise exception 'That phone address is not valid.' using errcode = '22023';
  end if;
  -- A phone that changes accounts moves to the new one.
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, auth.uid(), p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now();
end;
$$;

create or replace function public.unregister_push_token(p_token text)
returns void
language sql security definer set search_path = public, pg_temp
as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;

create or replace function public.set_reminders_enabled(p_enabled boolean)
returns boolean
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to change reminders.' using errcode = '28000';
  end if;
  if p_enabled is null then
    raise exception 'Choose on or off.' using errcode = '22023';
  end if;
  update public.users set reminders_enabled = p_enabled, updated_at = now() where id = auth.uid();
  return p_enabled;
end;
$$;

create or replace function public.get_reminders_enabled()
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select reminders_enabled from public.users where id = auth.uid();
$$;

-- Due: the day-before reminder once the appointment is 24 hours away (skipped when booked
-- less than 3 hours ahead, since the 2-hour one follows soon); the 2-hour one once it is
-- 2 hours away. Only confirmed appointments that have not started.
create or replace function public.claim_due_reminders(p_now timestamptz default now())
returns table (
  booking_id uuid, kind text, customer_id uuid, email text, push_tokens text[],
  service_name text, barber_name text, studio_name text, starts_at timestamptz, starts_local text
)
language plpgsql security definer set search_path = public, pg_temp
as $$
#variable_conflict use_column
begin
  return query
  with due as (
    select booking.id, reminder.kind
    from public.bookings booking
    join public.users customer on customer.id = booking.customer_id
    cross join lateral (values ('day_before'), ('two_hours')) reminder(kind)
    where booking.status = 'confirmed'
      and customer.reminders_enabled
      and booking.starts_at > p_now
      and (
        (reminder.kind = 'day_before'
          and booking.starts_at <= p_now + interval '24 hours'
          and booking.starts_at > p_now + interval '3 hours')
        or (reminder.kind = 'two_hours' and booking.starts_at <= p_now + interval '2 hours')
      )
  ),
  claimed as (
    insert into public.booking_reminders (booking_id, kind)
    select due.id, due.kind from due
    on conflict do nothing
    returning booking_reminders.booking_id, booking_reminders.kind
  )
  select booking.id, claimed.kind, booking.customer_id, auth_user.email::text,
    coalesce((select array_agg(token.token order by token.last_seen_at desc)
              from public.push_tokens token where token.user_id = booking.customer_id),
             '{}'::text[]),
    service.name, coalesce(barber_user.display_name, 'your barber'), studio.name,
    booking.starts_at,
    to_char(booking.starts_at at time zone
              case when exists (select 1 from pg_timezone_names zone where zone.name = studio.timezone)
                   then studio.timezone else 'UTC' end,
            'FMDay, FMMon FMDD "at" FMHH12:MI AM')
  from claimed
  join public.bookings booking on booking.id = claimed.booking_id
  join public.services service on service.id = booking.service_id
  join public.studios studio on studio.id = booking.studio_id
  left join public.users barber_user on barber_user.id = booking.barber_id
  left join auth.users auth_user on auth_user.id = booking.customer_id
  order by booking.starts_at;
end;
$$;

create or replace function public.forget_push_tokens(p_tokens text[])
returns integer
language sql security definer set search_path = public, pg_temp
as $$
  with gone as (delete from public.push_tokens where token = any(p_tokens) returning 1)
  select count(*)::integer from gone;
$$;

revoke all on function public.register_push_token(text, text) from public, anon;
revoke all on function public.unregister_push_token(text) from public, anon;
revoke all on function public.set_reminders_enabled(boolean) from public, anon;
revoke all on function public.get_reminders_enabled() from public, anon;
revoke all on function public.claim_due_reminders(timestamptz) from public, anon, authenticated;
revoke all on function public.forget_push_tokens(text[]) from public, anon, authenticated;

grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;
grant execute on function public.set_reminders_enabled(boolean) to authenticated;
grant execute on function public.get_reminders_enabled() to authenticated;
grant execute on function public.claim_due_reminders(timestamptz) to service_role;
grant execute on function public.forget_push_tokens(text[]) to service_role;
