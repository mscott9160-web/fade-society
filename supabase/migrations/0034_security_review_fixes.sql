-- Fixes from the pre-launch security review (22 Dec 2026). Each part says what it stops.
-- Checks that apply "in the app" use auth.uid(): the team's own fixes in the SQL editor or with
-- the service key have no signed-in user and are not limited.

-- 1. Booking requests: no booking yourself or your own shop, no booking someone who blocked you
--    (or whom you blocked), and a cap on open requests so one account can't fill a calendar.
create or replace function public.check_new_booking()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.customer_id = new.barber_id or exists (
    select 1 from public.studio_memberships
     where studio_id = new.studio_id and user_id = new.customer_id
  ) then
    raise exception using errcode = '42501', message = 'You can''t book your own shop.';
  end if;
  if public.users_blocked(new.customer_id, new.barber_id) then
    raise exception using errcode = '42501', message = 'This barber isn''t taking bookings from you.';
  end if;
  if (select count(*) from public.bookings
       where customer_id = new.customer_id and barber_id = new.barber_id
         and status = 'pending' and starts_at > now()) >= 2 then
    raise exception using errcode = '22023',
      message = 'You already have 2 requests waiting with this barber. Wait for an answer first.';
  end if;
  if (select count(*) from public.bookings
       where customer_id = new.customer_id and status = 'pending' and starts_at > now()) >= 5 then
    raise exception using errcode = '22023',
      message = 'You have 5 requests waiting. Wait for answers before asking for more.';
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_check_new on public.bookings;
create trigger bookings_check_new
  before insert on public.bookings
  for each row execute function public.check_new_booking();

-- 2. Booking changes: a visit can only be marked completed or no-show once it has started (this
--    stopped a barber "completing" future visits to collect reviews), and when a client moves a
--    confirmed appointment it goes back to the barber to confirm the new time.
create or replace function public.check_booking_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.status in ('completed', 'no_show') and new.status is distinct from old.status
     and new.starts_at > now() then
    raise exception using errcode = '22023',
      message = 'You can mark a visit completed or no-show once its time has started.';
  end if;
  if old.status = 'confirmed' and new.status = 'confirmed' and new.starts_at <> old.starts_at
     and auth.uid() = old.customer_id then
    new.status := 'pending';
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_check_change on public.bookings;
create trigger bookings_check_change
  before update on public.bookings
  for each row execute function public.check_booking_change();

-- 3. Reviews: nobody in the barber's shop can review that barber, and a rating counts each
--    client once (their latest review), so many bookings by one account can't stack ratings.
create or replace function public.check_review()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.customer_id = new.barber_id or exists (
    select 1 from public.studio_memberships member
      join public.barbers barber on barber.studio_id = member.studio_id
     where barber.id = new.barber_id and member.user_id = new.customer_id
  ) then
    raise exception using errcode = '42501', message = 'You can''t review your own shop.';
  end if;
  return new;
end;
$$;

drop trigger if exists reviews_check on public.reviews;
create trigger reviews_check
  before insert or update of customer_id, barber_id on public.reviews
  for each row execute function public.check_review();

create or replace function public.refresh_barber_rating()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  target uuid;
begin
  foreach target in array array[
    case when tg_op <> 'INSERT' then old.barber_id end,
    case when tg_op <> 'DELETE' then new.barber_id end
  ] loop
    continue when target is null;
    with latest as (
      select distinct on (customer_id) rating
        from public.reviews
       where barber_id = target and not hidden
       order by customer_id, updated_at desc
    )
    update public.barbers set
      rating_average = (select round(avg(rating)::numeric, 1) from latest),
      rating_count = (select count(*) from latest)
    where id = target;
  end loop;
  return null;
end;
$$;

-- Recount every barber under the new rule.
update public.barbers barber set
  rating_average = counted.average,
  rating_count = coalesce(counted.total, 0)
from (
  select b.id,
         (select round(avg(latest.rating)::numeric, 1) from (
            select distinct on (customer_id) rating from public.reviews
             where barber_id = b.id and not hidden order by customer_id, updated_at desc) latest) as average,
         (select count(distinct customer_id) from public.reviews
           where barber_id = b.id and not hidden) as total
    from public.barbers b
) counted
where counted.id = barber.id;

-- 4. Names: an empty name used to fall back to the start of the email address, which then showed
--    to barbers and on reviews. Now it falls back to "Client", and names are kept to 40 characters.
create or replace function public.provision_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.users (id, display_name)
  values (new.id, coalesce(left(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), 40), 'Client'))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.check_new_booking() from public, anon, authenticated;
revoke all on function public.check_booking_change() from public, anon, authenticated;
revoke all on function public.check_review() from public, anon, authenticated;

-- 5. Signed-out callers: several older functions were only revoked from public, and Supabase
--    grants new functions to anon separately. Each checks the signed-in user, so nothing leaked,
--    but nobody signed out needs any of them. Future functions start without anon too.
revoke execute on all functions in schema public from anon;
alter default privileges in schema public revoke execute on functions from anon;
