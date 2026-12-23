-- Barber applications: a signed-in client applies to list their chair; the team checks the
-- application by hand (see docs/barber-applications.md) and approves or declines it. Until it
-- is approved the person stays a client and never appears in Find.
--
-- * submit_barber_application() creates or updates the caller's application (one per person).
-- * get_my_barber_application() shows its status, and the reason if declined.
-- * approve_barber_application() and decline_barber_application() are for the team only
--   (service role, from the SQL editor). Approving creates the shop and its services, or joins
--   an existing shop, and makes the person a barber.

create table public.barber_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  shop_name text not null check (length(shop_name) between 2 and 80),
  shop_address text not null check (length(shop_address) between 5 and 200),
  time_zone text not null,
  specialty text check (specialty is null or length(specialty) <= 80),
  phone text not null check (length(phone) between 7 and 30),
  portfolio_url text check (portfolio_url is null or (length(portfolio_url) <= 300 and portfolio_url ~* '^https?://')),
  note text check (note is null or length(note) <= 500),
  -- [{"name": "Skin fade", "minutes": 45, "price_cents": 4000}, ...]
  services jsonb not null default '[]'::jsonb,
  decline_reason text check (decline_reason is null or length(decline_reason) <= 300),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index barber_applications_pending on public.barber_applications (submitted_at) where status = 'pending';
alter table public.barber_applications enable row level security;
-- No policies: everything goes through the functions below.

-- Checks the services list and returns it cleaned, or raises a message for the applicant.
create or replace function public.clean_application_services(p_services jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  item jsonb;
  cleaned jsonb := '[]'::jsonb;
  item_name text;
  minutes integer;
  price integer;
begin
  if p_services is null or jsonb_typeof(p_services) <> 'array' or jsonb_array_length(p_services) = 0 then
    raise exception 'Add at least one service.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_services) > 8 then
    raise exception 'List up to 8 services. You can add more later.' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(p_services) loop
    item_name := trim(item ->> 'name');
    begin
      minutes := (item ->> 'minutes')::integer;
      price := (item ->> 'price_cents')::integer;
    exception when others then
      raise exception 'Each service needs minutes and a price as numbers.' using errcode = '22023';
    end;
    if item_name is null or length(item_name) not between 2 and 60 then
      raise exception 'Give each service a name of 2 to 60 characters.' using errcode = '22023';
    end if;
    if minutes is null or minutes not between 5 and 480 then
      raise exception 'Service length must be between 5 and 480 minutes.' using errcode = '22023';
    end if;
    if price is null or price not between 0 and 100000 then
      raise exception 'Service price must be between $0 and $1,000.' using errcode = '22023';
    end if;
    cleaned := cleaned || jsonb_build_array(
      jsonb_build_object('name', item_name, 'minutes', minutes, 'price_cents', price));
  end loop;
  return cleaned;
end;
$$;

create or replace function public.submit_barber_application(
  p_shop_name text,
  p_shop_address text,
  p_time_zone text,
  p_phone text,
  p_services jsonb,
  p_specialty text default null,
  p_portfolio_url text default null,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  actor_role public.user_role;
  current_status text;
  clean_url text := nullif(trim(p_portfolio_url), '');
begin
  if actor is null then
    raise exception 'Sign in to apply.' using errcode = '28000';
  end if;
  select role into actor_role from public.users where id = actor;
  if actor_role is distinct from 'customer' then
    raise exception 'Your account already has barber tools.' using errcode = '22023';
  end if;
  select status into current_status from public.barber_applications where user_id = actor;
  if current_status = 'approved' then
    raise exception 'Your application was already approved.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_shop_name, ''))) not between 2 and 80 then
    raise exception 'Enter your shop''s name.' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_shop_address, ''))) not between 5 and 200 then
    raise exception 'Enter the shop''s full address.' using errcode = '22023';
  end if;
  if length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) not between 7 and 15
     or length(trim(p_phone)) > 30 then
    raise exception 'Enter a phone number we can call to check your details.' using errcode = '22023';
  end if;
  if not exists (select 1 from pg_timezone_names zone where zone.name = p_time_zone) then
    raise exception 'Choose the shop''s time zone.' using errcode = '22023';
  end if;
  if clean_url is not null and (clean_url !~* '^https?://' or length(clean_url) > 300) then
    raise exception 'Portfolio link must start with https://' using errcode = '22023';
  end if;
  if length(coalesce(p_specialty, '')) > 80 then
    raise exception 'Keep your specialty under 80 characters.' using errcode = '22023';
  end if;
  if length(coalesce(p_note, '')) > 500 then
    raise exception 'Keep your note under 500 characters.' using errcode = '22023';
  end if;

  insert into public.barber_applications as application (
    user_id, shop_name, shop_address, time_zone, specialty, phone, portfolio_url, note, services
  ) values (
    actor, trim(p_shop_name), trim(p_shop_address), p_time_zone, nullif(trim(p_specialty), ''),
    trim(p_phone), clean_url, nullif(trim(p_note), ''), public.clean_application_services(p_services)
  )
  on conflict (user_id) do update set
    shop_name = excluded.shop_name,
    shop_address = excluded.shop_address,
    time_zone = excluded.time_zone,
    specialty = excluded.specialty,
    phone = excluded.phone,
    portfolio_url = excluded.portfolio_url,
    note = excluded.note,
    services = excluded.services,
    status = 'pending',
    decline_reason = null,
    reviewed_at = null,
    submitted_at = now();

  insert into public.audit_events (actor_id, event_type, entity_type, entity_id)
  values (actor, 'barber_application_submitted', 'user', actor);
end;
$$;

create or replace function public.get_my_barber_application()
returns table (
  status text, shop_name text, shop_address text, time_zone text, specialty text, phone text,
  portfolio_url text, note text, services jsonb, decline_reason text, submitted_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select application.status, application.shop_name, application.shop_address,
    application.time_zone, application.specialty, application.phone, application.portfolio_url,
    application.note, application.services, application.decline_reason, application.submitted_at
  from public.barber_applications application
  where application.user_id = auth.uid();
$$;

-- Team only. p_studio_id joins an existing shop instead of creating one from the application.
create or replace function public.approve_barber_application(p_application_id uuid, p_studio_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  application public.barber_applications%rowtype;
  studio_id uuid := p_studio_id;
  item jsonb;
begin
  select * into application from public.barber_applications where id = p_application_id for update;
  if not found or application.status <> 'pending' then
    raise exception 'No pending application with that id.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.users where id = application.user_id and role = 'customer') then
    raise exception 'That person is no longer a client account.' using errcode = '22023';
  end if;

  if studio_id is null then
    insert into public.studios (name, address, timezone)
    values (application.shop_name, application.shop_address, application.time_zone)
    returning id into studio_id;
    for item in select value from jsonb_array_elements(application.services) loop
      insert into public.services (studio_id, name, duration_minutes, price_cents)
      values (studio_id, item ->> 'name', (item ->> 'minutes')::integer, (item ->> 'price_cents')::integer);
    end loop;
  elsif not exists (select 1 from public.studios where id = studio_id) then
    raise exception 'No shop with that id.' using errcode = 'P0002';
  end if;

  update public.users set role = 'barber', updated_at = now() where id = application.user_id;
  insert into public.studio_memberships (studio_id, user_id, membership_role)
  values (studio_id, application.user_id, 'barber')
  on conflict do nothing;
  insert into public.barbers (id, studio_id, specialty, active)
  values (application.user_id, studio_id, application.specialty, true);
  update public.barber_applications set status = 'approved', reviewed_at = now() where id = application.id;

  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (null, 'barber_application_approved', 'user', application.user_id,
          jsonb_build_object('studio_id', studio_id));
  return studio_id;
end;
$$;

-- Team only. The reason is shown to the applicant, who can fix and resend.
create or replace function public.decline_barber_application(p_application_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  applicant uuid;
begin
  if length(trim(coalesce(p_reason, ''))) not between 5 and 300 then
    raise exception 'Give the applicant a reason of 5 to 300 characters.' using errcode = '22023';
  end if;
  update public.barber_applications
     set status = 'declined', decline_reason = trim(p_reason), reviewed_at = now()
   where id = p_application_id and status = 'pending'
  returning user_id into applicant;
  if applicant is null then
    raise exception 'No pending application with that id.' using errcode = 'P0002';
  end if;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id)
  values (null, 'barber_application_declined', 'user', applicant);
end;
$$;

revoke all on function public.clean_application_services(jsonb) from public, anon, authenticated;
revoke all on function public.submit_barber_application(text, text, text, text, jsonb, text, text, text) from public, anon;
revoke all on function public.get_my_barber_application() from public, anon;
revoke all on function public.approve_barber_application(uuid, uuid) from public, anon, authenticated;
revoke all on function public.decline_barber_application(uuid, text) from public, anon, authenticated;

grant execute on function public.submit_barber_application(text, text, text, text, jsonb, text, text, text) to authenticated;
grant execute on function public.get_my_barber_application() to authenticated;
grant execute on function public.approve_barber_application(uuid, uuid) to service_role;
grant execute on function public.decline_barber_application(uuid, text) to service_role;
