-- Search details for Find: each active barber's next open time (for their shortest service,
-- using the same rules as booking) and the names of the services they offer, so clients can
-- search for "beard" and filter by "open in the next 7 days".

create or replace function public.list_barber_search_details()
returns table (barber_id uuid, next_open_at timestamptz, service_names text[])
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
#variable_conflict use_column
begin
  if auth.uid() is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  return query
  select barber.id,
    case when shortest.id is null then null else (
      select min(open_time.starts_at) from public.list_open_times(barber.id, shortest.id) open_time
    ) end,
    coalesce((
      select array_agg(service.name order by service.name)
        from public.services service
       where service.studio_id = barber.studio_id and service.active
    ), '{}')
  from public.barbers barber
  left join lateral (
    select service.id
      from public.services service
     where service.studio_id = barber.studio_id and service.active
     order by service.duration_minutes, service.id
     limit 1
  ) shortest on true
  where barber.active;
end;
$$;

revoke all on function public.list_barber_search_details() from public, anon;
grant execute on function public.list_barber_search_details() to authenticated;
