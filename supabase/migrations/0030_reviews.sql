-- Reviews: a star rating (1 to 5) and an optional short comment, left by the client after a
-- completed visit. No visit, no review: one per completed booking, by the client who booked it.
--
-- * submit_review() creates or updates the client's review of a completed booking.
-- * list_barber_reviews() shows a barber's reviews to signed-in people, newest first, with the
--   reviewer as a first name and initial ("Alex S.").
-- * reply_to_review() lets the barber answer publicly. Barbers cannot delete or edit reviews,
--   but report_review() sends one to the team (reports table) for a decision; the team hides a
--   review by setting reviews.hidden.
-- * barbers.rating_average and barbers.rating_count stay current through a trigger.

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  -- Deleting an account deletes its reviews: a comment is personal data.
  customer_id uuid not null references public.users(id) on delete cascade,
  barber_id uuid not null references public.barbers(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (comment is null or length(comment) <= 500),
  reply text check (reply is null or length(reply) <= 500),
  replied_at timestamptz,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reviews_barber_recent on public.reviews (barber_id, created_at desc) where not hidden;
alter table public.reviews enable row level security;
-- No policies: everything goes through the functions below.

alter table public.barbers
  add column rating_average numeric(2, 1),
  add column rating_count integer not null default 0;

alter table public.reports
  add column review_id uuid references public.reviews(id) on delete set null;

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
    update public.barbers set
      rating_average = (select round(avg(rating)::numeric, 1) from public.reviews
                        where barber_id = target and not hidden),
      rating_count = (select count(*) from public.reviews where barber_id = target and not hidden)
    where id = target;
  end loop;
  return null;
end;
$$;

create trigger reviews_refresh_barber_rating
  after insert or update of rating, hidden, barber_id or delete on public.reviews
  for each row execute function public.refresh_barber_rating();

create or replace function public.submit_review(p_booking_id uuid, p_rating integer, p_comment text default null)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  visit public.bookings%rowtype;
  clean_comment text := nullif(trim(p_comment), '');
  review_id uuid;
begin
  if actor is null then
    raise exception 'Sign in to leave a review.' using errcode = '28000';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose 1 to 5 stars.' using errcode = '22023';
  end if;
  if clean_comment is not null and length(clean_comment) > 500 then
    raise exception 'Keep your comment under 500 characters.' using errcode = '22023';
  end if;
  select * into visit from public.bookings where id = p_booking_id and customer_id = actor;
  if not found then
    raise exception 'That appointment could not be found.' using errcode = '42501';
  end if;
  if visit.status <> 'completed' then
    raise exception 'You can review a visit once the barber marks it completed.' using errcode = '22023';
  end if;
  if visit.barber_id is null then
    raise exception 'This barber is no longer on Fade Society.' using errcode = '22023';
  end if;

  insert into public.reviews (booking_id, customer_id, barber_id, rating, comment)
  values (visit.id, actor, visit.barber_id, p_rating, clean_comment)
  on conflict (booking_id) do update
    set rating = excluded.rating, comment = excluded.comment, updated_at = now()
  returning id into review_id;
  return review_id;
end;
$$;

-- The signed-in client's own reviews, to show which visits they already rated.
create or replace function public.list_my_reviews()
returns table (id uuid, booking_id uuid, rating smallint, comment text, reply text, created_at timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$
  select review.id, review.booking_id, review.rating, review.comment, review.reply, review.created_at
  from public.reviews review
  where review.customer_id = auth.uid()
  order by review.created_at desc;
$$;

create or replace function public.reviewer_name(p_display_name text)
returns text
language sql immutable set search_path = public, pg_temp
as $$
  select case
    when p_display_name is null or trim(p_display_name) = '' then 'Former client'
    when position(' ' in trim(p_display_name)) = 0 then trim(p_display_name)
    else split_part(trim(p_display_name), ' ', 1) || ' '
      || upper(left(regexp_replace(trim(p_display_name), '^\S+\s+', ''), 1)) || '.'
  end;
$$;

create or replace function public.list_barber_reviews(p_barber_id uuid, p_limit integer default 20)
returns table (
  id uuid, rating smallint, comment text, reviewer text, created_at timestamptz,
  reply text, replied_at timestamptz, mine boolean
)
language sql stable security definer set search_path = public, pg_temp
as $$
  select review.id, review.rating, review.comment, public.reviewer_name(person.display_name),
    review.created_at, review.reply, review.replied_at, review.customer_id = auth.uid()
  from public.reviews review
  join public.barbers barber on barber.id = review.barber_id and barber.active
  left join public.users person on person.id = review.customer_id
  where review.barber_id = p_barber_id and not review.hidden and auth.uid() is not null
  order by review.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

create or replace function public.reply_to_review(p_review_id uuid, p_reply text)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  clean_reply text := nullif(trim(p_reply), '');
begin
  if auth.uid() is null then
    raise exception 'Sign in to reply.' using errcode = '28000';
  end if;
  if clean_reply is not null and length(clean_reply) > 500 then
    raise exception 'Keep your reply under 500 characters.' using errcode = '22023';
  end if;
  update public.reviews
    set reply = clean_reply, replied_at = case when clean_reply is null then null else now() end
  where id = p_review_id and barber_id = auth.uid();
  if not found then
    raise exception 'Only the barber who was reviewed can reply.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.report_review(p_review_id uuid, p_reason text, p_details text default null)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  reviewed public.reviews%rowtype;
  details text;
  report_id uuid;
begin
  if actor is null then
    raise exception 'Sign in to report a review.' using errcode = '28000';
  end if;
  details := public.check_report(p_reason, p_details);
  select * into reviewed from public.reviews where id = p_review_id and barber_id = actor;
  if not found then
    raise exception 'Only the barber who was reviewed can report it.' using errcode = '42501';
  end if;
  insert into public.reports (reporter_id, reported_user_id, review_id, message_body, reason, details)
  values (actor, reviewed.customer_id, reviewed.id,
          reviewed.rating || ' stars' || coalesce(': ' || reviewed.comment, ''), p_reason, details)
  returning id into report_id;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (actor, 'review_reported', 'report', report_id, jsonb_build_object('reason', p_reason));
  return report_id;
end;
$$;

revoke all on function public.refresh_barber_rating() from public, anon, authenticated;
revoke all on function public.reviewer_name(text) from public, anon, authenticated;
revoke all on function public.submit_review(uuid, integer, text) from public, anon;
revoke all on function public.list_my_reviews() from public, anon;
revoke all on function public.list_barber_reviews(uuid, integer) from public, anon;
revoke all on function public.reply_to_review(uuid, text) from public, anon;
revoke all on function public.report_review(uuid, text, text) from public, anon;

grant execute on function public.submit_review(uuid, integer, text) to authenticated;
grant execute on function public.list_my_reviews() to authenticated;
grant execute on function public.list_barber_reviews(uuid, integer) to authenticated;
grant execute on function public.reply_to_review(uuid, text) to authenticated;
grant execute on function public.report_review(uuid, text, text) to authenticated;
