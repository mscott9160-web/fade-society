-- One query for the weekly check-in: how the last N days went. Team only (service role), run in
-- the SQL editor:  select * from weekly_summary();   or for 30 days: select * from weekly_summary(30);
-- Counts only; no names, messages or contact details. See docs/weekly-summary.md.

create or replace function public.weekly_summary(p_days integer default 7)
returns table (area text, measure text, value numeric)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with since as (select now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 366))) as at),
  visits as (
    select b.* from public.bookings b, since where b.starts_at >= since.at and b.starts_at < now()
  )
  select * from (values
    ('people', 'new accounts',
      (select count(*) from public.users u, since where u.created_at >= since.at)::numeric),
    ('people', 'barbers taking bookings',
      (select count(*) from public.barbers where active)::numeric),
    ('people', 'barber applications waiting',
      (select count(*) from public.barber_applications where status = 'pending')::numeric),

    ('bookings', 'requests made',
      (select count(*) from public.bookings b, since where b.created_at >= since.at)::numeric),
    ('bookings', 'requests still waiting for the barber',
      (select count(*) from public.bookings where status = 'pending' and starts_at > now())::numeric),
    ('bookings', 'appointments in the period',
      (select count(*) from visits)::numeric),
    ('bookings', 'completed',
      (select count(*) from visits where status = 'completed')::numeric),
    ('bookings', 'no-shows',
      (select count(*) from visits where status = 'no_show')::numeric),
    ('bookings', 'cancelled by the client',
      (select count(*) from visits where status = 'cancelled')::numeric),
    ('bookings', 'declined by the barber',
      (select count(*) from visits where status = 'declined')::numeric),
    ('bookings', 'past but never marked completed or no-show',
      (select count(*) from visits where status in ('pending', 'confirmed'))::numeric),

    ('reviews', 'new reviews',
      (select count(*) from public.reviews r, since where r.created_at >= since.at)::numeric),
    ('reviews', 'average stars of new reviews',
      (select round(avg(rating)::numeric, 1) from public.reviews r, since where r.created_at >= since.at)),

    ('safety', 'reports made',
      (select count(*) from public.reports r, since where r.created_at >= since.at)::numeric),
    ('safety', 'reports not yet resolved',
      (select count(*) from public.reports where status <> 'resolved')::numeric),
    ('safety', 'hours the oldest unresolved report has waited',
      (select round(extract(epoch from now() - min(created_at)) / 3600)::numeric
         from public.reports where status <> 'resolved')),

    ('app', 'crashes',
      (select count(*) from public.app_errors e, since where e.created_at >= since.at)::numeric),
    ('app', 'people who had a crash',
      (select count(distinct user_id) from public.app_errors e, since where e.created_at >= since.at)::numeric),
    ('app', 'crashes that closed the app',
      (select count(*) from public.app_errors e, since where e.created_at >= since.at and fatal)::numeric)
  ) as summary(area, measure, value);
$$;

revoke all on function public.weekly_summary(integer) from public, anon, authenticated;
grant execute on function public.weekly_summary(integer) to service_role;
