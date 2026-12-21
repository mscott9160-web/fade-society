-- Weekly hours: a barber sets the hours they work each day, days off, and an optional gap
-- between appointments. Clients see start times every 15 minutes, up to 14 days ahead, where
-- the chosen service fits.
--
-- How it fits the existing schedule:
-- * One-off times barbers add (availability_slots) keep working as extra openings.
-- * Booking a time from weekly hours creates an availability_slots row for exactly that
--   appointment (from_weekly_hours = true, available = false). The existing no-overlap rule
--   on availability_slots therefore still stops two bookings for the same time, and decline,
--   close, reopen and remove keep working on it.
-- * When such a time is freed (cancelled, declined and kept open, rescheduled away, reopened),
--   its row is deleted so the weekly hours apply again.
-- * Times are worked out in the shop's time zone, so a 9:00 start stays 9:00 across daylight
--   saving changes.

alter table public.barbers
  add column buffer_minutes integer not null default 0
    check (buffer_minutes between 0 and 60);

alter table public.availability_slots
  add column from_weekly_hours boolean not null default false;

create table public.barber_weekly_hours (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Sunday, as extract(dow)
  starts_at time not null,
  ends_at time not null,
  check (starts_at < ends_at)
);
create index barber_weekly_hours_barber_idx on public.barber_weekly_hours (barber_id, weekday);

create table public.barber_days_off (
  barber_id uuid not null references public.barbers(id) on delete cascade,
  day date not null,
  primary key (barber_id, day)
);

-- Read and changed only through the functions below.
alter table public.barber_weekly_hours enable row level security;
alter table public.barber_days_off enable row level security;

-- How far ahead clients can book, and the step between offered start times.
create or replace function public.booking_window()
returns interval language sql immutable as $$ select interval '14 days' $$;

-- The shop's time zone, or null when it has not been set (the column defaults to UTC).
create or replace function public.barber_time_zone(p_barber_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select studio.timezone
    from public.barbers barber
    join public.studios studio on studio.id = barber.studio_id
   where barber.id = p_barber_id
     and studio.timezone <> 'UTC'
     and exists (select 1 from pg_timezone_names zone where zone.name = studio.timezone);
$$;

-- Frees a booking's time: a weekly-hours time is deleted so the hours apply again; a one-off
-- time is reopened. Call only once no active booking points at the slot.
create or replace function public.release_slot(p_slot_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_slot_id is null then return; end if;
  delete from public.availability_slots where id = p_slot_id and from_weekly_hours;
  update public.availability_slots set available = true where id = p_slot_id;
end;
$$;

-- Start times a client can book for one service. p_ignore_booking_id lets a client moving
-- their own appointment see times that overlap the one they are leaving.
create or replace function public.list_open_times(
  p_barber_id uuid,
  p_service_id uuid,
  p_ignore_booking_id uuid default null
)
returns table (starts_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  zone text;
  duration integer;
  gap interval;
  window_end timestamptz := now() + public.booking_window();
  ignored_slot uuid;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  select make_interval(mins => barber.buffer_minutes), service.duration_minutes
    into gap, duration
    from public.barbers barber
    join public.services service on service.studio_id = barber.studio_id
   where barber.id = p_barber_id
     and barber.active
     and service.id = p_service_id
     and service.active;
  if not found then
    raise exception using errcode = 'P0002', message = 'Service is not available for this barber';
  end if;
  zone := public.barber_time_zone(p_barber_id);

  -- Only the caller's own weekly-hours time can be ignored; it is moved, not left behind.
  select booking.availability_slot_id
    into ignored_slot
    from public.bookings booking
    join public.availability_slots slot on slot.id = booking.availability_slot_id
   where booking.id = p_ignore_booking_id
     and booking.customer_id = auth.uid()
     and booking.status in ('pending', 'confirmed')
     and slot.from_weekly_hours;

  return query
  with taken as (
    select slot.starts_at, slot.ends_at
      from public.availability_slots slot
     where slot.barber_id = p_barber_id
       and slot.ends_at > now()
       and slot.starts_at < window_end + interval '1 day'
       and slot.id is distinct from ignored_slot
  ),
  one_off as (
    select slot.starts_at
      from public.availability_slots slot
     where slot.barber_id = p_barber_id
       and slot.available
       and slot.starts_at > now()
       and slot.starts_at < window_end
       and slot.starts_at + make_interval(mins => duration) <= slot.ends_at
  ),
  days as (
    select day::date as day
      from generate_series(
        (now() at time zone zone)::date::timestamp,
        (window_end at time zone zone)::date::timestamp,
        interval '1 day'
      ) day
     where zone is not null
  ),
  from_hours as (
    select candidate as starts_at
      from days
      join public.barber_weekly_hours hours
        on hours.barber_id = p_barber_id
       and hours.weekday = extract(dow from days.day)
      cross join lateral generate_series(
        (days.day + hours.starts_at) at time zone zone,
        ((days.day + hours.ends_at) at time zone zone) - make_interval(mins => duration),
        interval '15 minutes'
      ) candidate
     where not exists (
             select 1 from public.barber_days_off off
              where off.barber_id = p_barber_id and off.day = days.day
           )
       and candidate > now()
       and candidate < window_end
       and not exists (
             select 1 from taken
              where tstzrange(taken.starts_at, taken.ends_at, '[)')
                 && tstzrange(candidate - gap, candidate + make_interval(mins => duration) + gap, '[)')
           )
  )
  select open_time.starts_at
    from (select one_off.starts_at from one_off union select from_hours.starts_at from from_hours) open_time
   order by open_time.starts_at;
end;
$$;

-- Holds the time for a booking: an open one-off time if one starts exactly then, otherwise a
-- new weekly-hours time. Raises if the time is not open.
create or replace function public.claim_time(
  p_barber_id uuid,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_duration integer,
  p_ignore_booking_id uuid default null
)
returns public.availability_slots
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed public.availability_slots%rowtype;
begin
  select * into claimed
    from public.availability_slots
   where barber_id = p_barber_id
     and starts_at = p_starts_at
     and available
   for update;
  if found then
    if claimed.starts_at + make_interval(mins => p_duration) > claimed.ends_at then
      raise exception using errcode = '22023', message = 'Service duration does not fit the requested slot';
    end if;
    update public.availability_slots set available = false where id = claimed.id returning * into claimed;
    return claimed;
  end if;

  if not exists (
    select 1 from public.list_open_times(p_barber_id, p_service_id, p_ignore_booking_id) open_time
     where open_time.starts_at = p_starts_at
  ) then
    raise exception using errcode = 'P0002', message = 'Requested slot is unavailable';
  end if;

  begin
    insert into public.availability_slots (barber_id, starts_at, ends_at, available, from_weekly_hours)
    values (p_barber_id, p_starts_at, p_starts_at + make_interval(mins => p_duration), false, true)
    returning * into claimed;
  exception when exclusion_violation or unique_violation then
    -- Someone else booked an overlapping time a moment earlier.
    raise exception using errcode = 'P0002', message = 'Requested slot is unavailable';
  end;
  return claimed;
end;
$$;

-- Same as 0022, but the time comes from claim_time so weekly hours can be booked.
create or replace function public.create_booking(
  p_service_id uuid,
  p_barber_id uuid,
  p_starts_at timestamptz,
  p_idempotency_key text
)
returns setof public.bookings
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  selected_slot public.availability_slots%rowtype;
  selected_service public.services%rowtype;
  selected_barber public.barbers%rowtype;
  existing_key public.booking_idempotency_keys%rowtype;
  request_hash text;
  created_booking public.bookings%rowtype;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 or length(p_idempotency_key) > 200 then
    raise exception using errcode = '22023', message = 'A valid idempotency key is required';
  end if;

  if not exists (select 1 from public.users where id = current_user_id) then
    raise exception using errcode = '42501', message = 'Authenticated user profile is required';
  end if;

  request_hash := encode(
    digest(
      jsonb_build_object('service_id', p_service_id, 'barber_id', p_barber_id, 'starts_at', p_starts_at)::text,
      'sha256'
    ),
    'hex'
  );

  insert into public.booking_idempotency_keys (actor_id, idempotency_key, request_hash)
  values (current_user_id, trim(p_idempotency_key), request_hash)
  on conflict (actor_id, idempotency_key) do nothing;

  select * into existing_key
    from public.booking_idempotency_keys
   where actor_id = current_user_id and idempotency_key = trim(p_idempotency_key)
   for update;

  if existing_key.request_hash <> request_hash then
    raise exception using errcode = '22023', message = 'Idempotency key was reused for a different booking request';
  end if;

  if existing_key.booking_id is not null then
    return query select * from public.bookings where id = existing_key.booking_id;
    return;
  end if;

  if p_starts_at is null or p_starts_at <= now() then
    raise exception using errcode = '22023', message = 'Appointments must be booked in the future';
  end if;

  select * into selected_barber from public.barbers where id = p_barber_id and active;
  if not found then
    raise exception using errcode = 'P0002', message = 'Barber is unavailable';
  end if;

  select * into selected_service
    from public.services
   where id = p_service_id and studio_id = selected_barber.studio_id and active;
  if not found then
    raise exception using errcode = 'P0002', message = 'Service is not available for this barber';
  end if;

  selected_slot := public.claim_time(p_barber_id, p_service_id, p_starts_at, selected_service.duration_minutes);

  insert into public.bookings (
    customer_id, barber_id, studio_id, service_id, availability_slot_id,
    starts_at, ends_at, price_cents, status
  ) values (
    current_user_id, selected_barber.id, selected_barber.studio_id, selected_service.id, selected_slot.id,
    selected_slot.starts_at, selected_slot.starts_at + make_interval(mins => selected_service.duration_minutes),
    selected_service.price_cents, 'pending'
  )
  returning * into created_booking;

  update public.booking_idempotency_keys
     set booking_id = created_booking.id
   where actor_id = current_user_id and idempotency_key = trim(p_idempotency_key);

  return next created_booking;
end;
$$;

-- Same as 0015, but frees the time with release_slot.
create or replace function public.cancel_my_booking(p_booking_id uuid)
returns setof public.bookings
language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare current_user_id uuid := auth.uid(); target_booking public.bookings%rowtype; previous_status public.booking_status;
begin
  if current_user_id is null then raise exception using errcode = '42501', message = 'Authentication required'; end if;
  select * into target_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Booking not found'; end if;
  if target_booking.customer_id <> current_user_id then raise exception using errcode = '42501', message = 'You are not authorized to change this booking'; end if;
  if target_booking.status = 'cancelled' then return next target_booking; return; end if;
  if target_booking.status not in ('pending', 'confirmed') then raise exception using errcode = '22023', message = 'Only pending or confirmed bookings can be cancelled'; end if;
  if target_booking.starts_at <= now() then raise exception using errcode = '22023', message = 'Past bookings cannot be cancelled'; end if;
  if target_booking.starts_at <= now() + interval '24 hours' then raise exception using errcode = '22023', message = 'Bookings can only be cancelled more than 24 hours before the appointment'; end if;
  previous_status := target_booking.status;
  update public.bookings set status = 'cancelled', updated_at = now() where id = target_booking.id returning * into target_booking;
  perform public.release_slot(target_booking.availability_slot_id);
  select * into target_booking from public.bookings where id = target_booking.id;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata) values (current_user_id, 'booking_cancelled', 'booking', target_booking.id, jsonb_build_object('previous_status', previous_status));
  return next target_booking;
end;
$$;

-- Same as 0015, but the new time can come from weekly hours.
create or replace function public.reschedule_my_booking(p_booking_id uuid, p_starts_at timestamptz)
returns setof public.bookings
language plpgsql security definer set search_path = public, extensions, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  target_booking public.bookings%rowtype;
  old_slot public.availability_slots%rowtype;
  new_slot public.availability_slots%rowtype;
  service_duration integer;
  previous_starts_at timestamptz;
begin
  if current_user_id is null then raise exception using errcode = '42501', message = 'Authentication required'; end if;
  if p_starts_at is null or p_starts_at <= now() then raise exception using errcode = '22023', message = 'Rescheduled appointments must be in the future'; end if;
  select * into target_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Booking not found'; end if;
  if target_booking.customer_id <> current_user_id then raise exception using errcode = '42501', message = 'You are not authorized to change this booking'; end if;
  if target_booking.status not in ('pending', 'confirmed') then raise exception using errcode = '22023', message = 'Only pending or confirmed bookings can be rescheduled'; end if;
  if target_booking.starts_at <= now() then raise exception using errcode = '22023', message = 'Past bookings cannot be rescheduled'; end if;
  if target_booking.starts_at <= now() + interval '24 hours' then raise exception using errcode = '22023', message = 'Bookings can only be rescheduled more than 24 hours before the appointment'; end if;
  if p_starts_at = target_booking.starts_at then return next target_booking; return; end if;
  select duration_minutes into service_duration from public.services where id = target_booking.service_id and active;
  if service_duration is null then raise exception using errcode = 'P0002', message = 'Service is no longer offered'; end if;
  select * into old_slot from public.availability_slots where id = target_booking.availability_slot_id for update;
  previous_starts_at := target_booking.starts_at;

  if old_slot.from_weekly_hours
     and not exists (select 1 from public.availability_slots
                      where barber_id = target_booking.barber_id and starts_at = p_starts_at and available) then
    -- Weekly hours to weekly hours: move the held time itself, so it never overlaps its old self.
    if not exists (
      select 1 from public.list_open_times(target_booking.barber_id, target_booking.service_id, target_booking.id) open_time
       where open_time.starts_at = p_starts_at
    ) then
      raise exception using errcode = 'P0002', message = 'Requested slot is unavailable';
    end if;
    begin
      update public.availability_slots
         set starts_at = p_starts_at, ends_at = p_starts_at + make_interval(mins => service_duration)
       where id = old_slot.id
      returning * into new_slot;
    exception when exclusion_violation or unique_violation then
      raise exception using errcode = 'P0002', message = 'Requested slot is unavailable';
    end;
  else
    new_slot := public.claim_time(target_booking.barber_id, target_booking.service_id, p_starts_at, service_duration, target_booking.id);
  end if;

  update public.bookings
     set availability_slot_id = new_slot.id,
         starts_at = new_slot.starts_at,
         ends_at = new_slot.starts_at + make_interval(mins => service_duration),
         updated_at = now()
   where id = target_booking.id
  returning * into target_booking;
  if old_slot.id is distinct from new_slot.id then
    perform public.release_slot(old_slot.id);
  end if;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata) values (current_user_id, 'booking_rescheduled', 'booking', target_booking.id, jsonb_build_object('previous_starts_at', previous_starts_at, 'starts_at', target_booking.starts_at));
  return next target_booking;
end;
$$;

-- Same as 0023, but keeping a declined time open uses release_slot.
create or replace function public.update_booking_status(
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
    perform public.release_slot(target_booking.availability_slot_id);
    select * into target_booking from public.bookings where id = target_booking.id;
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

-- Same as 0023, but reopening a closed weekly-hours time gives it back to the weekly hours.
create or replace function public.reopen_provider_availability(p_slot_id uuid)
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
    if target_slot.from_weekly_hours then
      delete from public.availability_slots where id = target_slot.id;
      target_slot.available := true;
    else
      update public.availability_slots set available = true where id = target_slot.id
      returning * into target_slot;
    end if;
    insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
    values (auth.uid(), 'provider_availability_reopened', 'availability_slot', target_slot.id,
      jsonb_build_object('barber_id', target_slot.barber_id, 'starts_at', target_slot.starts_at, 'ends_at', target_slot.ends_at));
  end if;
  return next target_slot;
end;
$$;

-- The barber's weekly hours, days off and gap, for the schedule screen.
create or replace function public.get_weekly_schedule(p_barber_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if not public.can_manage_barber_schedule(p_barber_id) then
    raise exception using errcode = '42501', message = 'You are not authorized to view this schedule';
  end if;
  return jsonb_build_object(
    'time_zone', public.barber_time_zone(p_barber_id),
    'buffer_minutes', (select buffer_minutes from public.barbers where id = p_barber_id),
    'hours', coalesce((
      select jsonb_agg(jsonb_build_object(
               'weekday', hours.weekday,
               'starts_at', to_char(hours.starts_at, 'HH24:MI'),
               'ends_at', to_char(hours.ends_at, 'HH24:MI'))
             order by hours.weekday, hours.starts_at)
        from public.barber_weekly_hours hours
       where hours.barber_id = p_barber_id), '[]'::jsonb),
    'days_off', coalesce((
      select jsonb_agg(off.day order by off.day)
        from public.barber_days_off off
       where off.barber_id = p_barber_id
         and off.day >= (now() at time zone coalesce(public.barber_time_zone(p_barber_id), 'UTC'))::date), '[]'::jsonb)
  );
end;
$$;

-- Replaces the barber's weekly hours and gap. p_hours: [{weekday, starts_at "HH:MM", ends_at}].
-- Appointments already booked are kept, even if they now fall outside the hours.
create or replace function public.set_weekly_hours(p_barber_id uuid, p_hours jsonb, p_buffer_minutes integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  entry jsonb;
  day_of_week smallint;
  opens time;
  closes time;
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if not public.can_manage_barber_schedule(p_barber_id) then
    raise exception using errcode = '42501', message = 'You are not authorized to edit this schedule';
  end if;
  if public.barber_time_zone(p_barber_id) is null then
    raise exception using errcode = '22023', message = 'Set the shop''s time zone before adding weekly hours';
  end if;
  if p_buffer_minutes is null or p_buffer_minutes not between 0 and 60 then
    raise exception using errcode = '22023', message = 'The gap between appointments must be 0 to 60 minutes';
  end if;
  if p_hours is null or jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) > 28 then
    raise exception using errcode = '22023', message = 'Weekly hours are not in the expected format';
  end if;

  delete from public.barber_weekly_hours where barber_id = p_barber_id;
  for entry in select value from jsonb_array_elements(p_hours) loop
    begin
      day_of_week := (entry ->> 'weekday')::smallint;
      opens := (entry ->> 'starts_at')::time;
      closes := (entry ->> 'ends_at')::time;
    exception when others then
      raise exception using errcode = '22023', message = 'Weekly hours are not in the expected format';
    end;
    if day_of_week is null or day_of_week not between 0 and 6 or opens is null or closes is null then
      raise exception using errcode = '22023', message = 'Weekly hours are not in the expected format';
    end if;
    if opens >= closes then
      raise exception using errcode = '22023', message = 'Each day''s hours must end after they start';
    end if;
    if exists (
      select 1 from public.barber_weekly_hours hours
       where hours.barber_id = p_barber_id and hours.weekday = day_of_week
         and hours.starts_at < closes and opens < hours.ends_at
    ) then
      raise exception using errcode = '22023', message = 'Hours on the same day cannot overlap';
    end if;
    insert into public.barber_weekly_hours (barber_id, weekday, starts_at, ends_at)
    values (p_barber_id, day_of_week, opens, closes);
  end loop;

  update public.barbers set buffer_minutes = p_buffer_minutes where id = p_barber_id;

  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (auth.uid(), 'weekly_hours_updated', 'barber', p_barber_id,
    jsonb_build_object('hours', p_hours, 'buffer_minutes', p_buffer_minutes));
  return public.get_weekly_schedule(p_barber_id);
end;
$$;

-- Adds or removes a day off. Appointments already booked that day are kept.
create or replace function public.set_day_off(p_barber_id uuid, p_day date, p_off boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if not public.can_manage_barber_schedule(p_barber_id) then
    raise exception using errcode = '42501', message = 'You are not authorized to edit this schedule';
  end if;
  if p_day is null then
    raise exception using errcode = '22023', message = 'Choose a day';
  end if;
  if p_off then
    insert into public.barber_days_off (barber_id, day) values (p_barber_id, p_day) on conflict do nothing;
  else
    delete from public.barber_days_off where barber_id = p_barber_id and day = p_day;
  end if;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (auth.uid(), case when p_off then 'day_off_added' else 'day_off_removed' end, 'barber', p_barber_id,
    jsonb_build_object('day', p_day));
  return public.get_weekly_schedule(p_barber_id);
end;
$$;

-- Helpers run inside the functions above. Supabase grants new functions to anon and
-- authenticated by default, so revoke those by name.
revoke all on function public.booking_window() from public, anon, authenticated;
revoke all on function public.barber_time_zone(uuid) from public, anon, authenticated;
revoke all on function public.release_slot(uuid) from public, anon, authenticated;
revoke all on function public.claim_time(uuid, uuid, timestamptz, integer, uuid) from public, anon, authenticated;

revoke all on function public.list_open_times(uuid, uuid, uuid) from public, anon;
revoke all on function public.get_weekly_schedule(uuid) from public, anon;
revoke all on function public.set_weekly_hours(uuid, jsonb, integer) from public, anon;
revoke all on function public.set_day_off(uuid, date, boolean) from public, anon;
grant execute on function public.list_open_times(uuid, uuid, uuid) to authenticated;
grant execute on function public.get_weekly_schedule(uuid) to authenticated;
grant execute on function public.set_weekly_hours(uuid, jsonb, integer) to authenticated;
grant execute on function public.set_day_off(uuid, date, boolean) to authenticated;
