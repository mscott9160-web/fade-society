-- Bookings for the same barber take turns, so the barber's gap between appointments holds even
-- when several people book nearby times at the same moment. Same as 0025 apart from the lock.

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
  -- One claim at a time per barber. Without this, two people booking nearby times at the same
  -- moment each check the open times before the other's booking is saved, and both get in
  -- with no gap between them (found by the load test, tests/load). The lock is held until the
  -- booking is saved; the open-times check below then sees every earlier booking.
  perform pg_advisory_xact_lock(hashtextextended('claim_time:' || p_barber_id::text, 0));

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

revoke all on function public.claim_time(uuid, uuid, timestamptz, integer, uuid) from public, anon, authenticated;
