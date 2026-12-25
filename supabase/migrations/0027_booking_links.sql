-- Personal booking links. Each barber gets a short, readable handle, so they can share
-- <web address>/b/<handle> with their clients. Opening it goes straight to booking with them.
--
-- * Handles are made from the barber's name when the barber is added (jordan-fade,
--   jordan-fade-2, ...). Barbers can change theirs with set_my_booking_handle().
-- * Rules: 3 to 30 characters, lowercase letters, numbers and single hyphens, starting and
--   ending with a letter or number. Unique, ignoring nothing else.
-- * Handles are read like the rest of a barber's public profile: by signed-in people, for
--   active barbers only (policy barbers_read_authenticated).

alter table public.barbers add column handle text;

alter table public.barbers
  add constraint barbers_handle_format
    check (handle ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(handle) between 3 and 30);

-- Turns a name into a handle that is free, or into the requested handle's next free variant.
create or replace function public.make_barber_handle(p_name text, p_barber_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  base text;
  candidate text;
  n integer := 1;
begin
  base := lower(coalesce(p_name, ''));
  base := regexp_replace(base, '[^a-z0-9]+', '-', 'g');
  base := trim(both '-' from base);
  base := left(base, 26);
  base := trim(both '-' from base);
  if char_length(base) < 3 then
    base := 'barber';
  end if;
  candidate := base;
  while exists (select 1 from public.barbers where handle = candidate and id <> p_barber_id) loop
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  return candidate;
end;
$$;

revoke all on function public.make_barber_handle(text, uuid) from public, anon, authenticated;

-- Existing barbers get a handle from their name. Whoever joined first keeps the plain one
-- (jordan-fade) when two share a name.
do $$
declare
  barber record;
begin
  for barber in
    select b.id, u.display_name from public.barbers b join public.users u on u.id = b.id
    order by u.created_at, b.id
  loop
    update public.barbers
       set handle = public.make_barber_handle(barber.display_name, barber.id)
     where id = barber.id;
  end loop;
end;
$$;

alter table public.barbers alter column handle set not null;
create unique index barbers_handle_key on public.barbers (handle);

-- New barbers get one too, unless one was given.
create or replace function public.set_barber_handle()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.handle is null then
    new.handle := public.make_barber_handle(
      (select display_name from public.users where id = new.id),
      new.id
    );
  end if;
  return new;
end;
$$;

revoke all on function public.set_barber_handle() from public, anon, authenticated;

create trigger barbers_set_handle
  before insert on public.barbers
  for each row execute function public.set_barber_handle();

-- A barber changes their own link. Returns the saved handle.
create or replace function public.set_my_booking_handle(p_handle text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me uuid := auth.uid();
  wanted text := lower(trim(coalesce(p_handle, '')));
  previous text;
begin
  if me is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  select handle into previous from public.barbers where id = me and active for update;
  if not found then
    raise exception 'Only barbers have a booking link' using errcode = '42501';
  end if;
  if char_length(wanted) < 3 or char_length(wanted) > 30 then
    raise exception 'Your link name must be 3 to 30 characters.' using errcode = '22023';
  end if;
  if wanted !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'Use only letters, numbers and single hyphens, starting and ending with a letter or number.'
      using errcode = '22023';
  end if;
  if wanted = previous then
    return wanted;
  end if;
  if exists (select 1 from public.barbers where handle = wanted) then
    raise exception 'That link name is taken. Try another.' using errcode = '23505';
  end if;
  update public.barbers set handle = wanted where id = me;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (me, 'booking_handle_changed', 'barber', me,
          jsonb_build_object('previous_handle', previous, 'handle', wanted));
  return wanted;
exception
  when unique_violation then
    raise exception 'That link name is taken. Try another.' using errcode = '23505';
end;
$$;

revoke all on function public.set_my_booking_handle(text) from public, anon;
grant execute on function public.set_my_booking_handle(text) to authenticated;
