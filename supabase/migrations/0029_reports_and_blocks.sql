-- Reporting and blocking, which the App Store and Google Play require wherever people can
-- message each other.
--
-- * report_message() and report_user() let someone flag a message or a person they share a
--   conversation with. The report keeps a copy of the message, so the evidence survives if it
--   is later deleted. Reports are read by the team in the Supabase dashboard (table reports);
--   the app cannot read them.
-- * block_user() stops two people messaging each other in either direction, and hides the
--   conversation from the blocker's inbox. unblock_user() and list_my_blocks() undo and list.

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.users(id) on delete set null,
  reported_user_id uuid references public.users(id) on delete set null,
  message_id uuid references public.messages(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  message_body text,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'safety', 'other')),
  details text check (details is null or length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved')),
  created_at timestamptz not null default now()
);
create index reports_open on public.reports (created_at) where status = 'open';
alter table public.reports enable row level security;

create table public.user_blocks (
  blocker_id uuid not null references public.users(id) on delete cascade,
  blocked_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index user_blocks_blocked on public.user_blocks (blocked_id);
alter table public.user_blocks enable row level security;

create or replace function public.users_blocked(p_a uuid, p_b uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

-- Whether the signed-in person shares a conversation with p_user_id.
create or replace function public.shares_conversation_with(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.conversation_members mine
    join public.conversation_members theirs
      on theirs.conversation_id = mine.conversation_id and theirs.user_id = p_user_id
    where mine.user_id = auth.uid()
  );
$$;

-- Every way of sending a message goes through this check.
create or replace function public.refuse_blocked_messages()
returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1 from public.conversation_members other
    where other.conversation_id = new.conversation_id
      and other.user_id <> new.sender_id
      and public.users_blocked(new.sender_id, other.user_id)
  ) then
    raise exception 'You can''t message this person.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger messages_refuse_blocked
  before insert on public.messages
  for each row execute function public.refuse_blocked_messages();

create or replace function public.check_report(p_reason text, p_details text)
returns text
language plpgsql immutable set search_path = public, pg_temp
as $$
begin
  if p_reason is null or p_reason not in ('spam', 'harassment', 'inappropriate', 'safety', 'other') then
    raise exception 'Choose a reason for the report.' using errcode = '22023';
  end if;
  if p_details is not null and length(p_details) > 1000 then
    raise exception 'Keep the details under 1000 characters.' using errcode = '22023';
  end if;
  return nullif(trim(p_details), '');
end;
$$;

create or replace function public.report_message(p_message_id uuid, p_reason text, p_details text default null)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  reported public.messages%rowtype;
  details text;
  report_id uuid;
begin
  if actor is null then
    raise exception 'Sign in to report a message.' using errcode = '28000';
  end if;
  details := public.check_report(p_reason, p_details);
  select * into reported from public.messages where id = p_message_id;
  if not found or not exists (
    select 1 from public.conversation_members
    where conversation_id = reported.conversation_id and user_id = actor
  ) then
    raise exception 'That message could not be found.' using errcode = '42501';
  end if;
  if reported.sender_id = actor then
    raise exception 'You can''t report your own message.' using errcode = '22023';
  end if;

  insert into public.reports (reporter_id, reported_user_id, message_id, conversation_id, message_body, reason, details)
  values (actor, reported.sender_id, reported.id, reported.conversation_id, reported.body, p_reason, details)
  returning id into report_id;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (actor, 'message_reported', 'report', report_id, jsonb_build_object('reason', p_reason));
  return report_id;
end;
$$;

create or replace function public.report_user(p_user_id uuid, p_reason text, p_details text default null)
returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  details text;
  report_id uuid;
begin
  if actor is null then
    raise exception 'Sign in to report someone.' using errcode = '28000';
  end if;
  details := public.check_report(p_reason, p_details);
  if p_user_id is null or p_user_id = actor then
    raise exception 'You can''t report yourself.' using errcode = '22023';
  end if;
  if not public.shares_conversation_with(p_user_id) then
    raise exception 'You can only report people you have talked with.' using errcode = '42501';
  end if;

  insert into public.reports (reporter_id, reported_user_id, reason, details)
  values (actor, p_user_id, p_reason, details)
  returning id into report_id;
  insert into public.audit_events (actor_id, event_type, entity_type, entity_id, metadata)
  values (actor, 'user_reported', 'report', report_id, jsonb_build_object('reason', p_reason));
  return report_id;
end;
$$;

create or replace function public.block_user(p_user_id uuid)
returns void
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to block someone.' using errcode = '28000';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'You can''t block yourself.' using errcode = '22023';
  end if;
  if not public.shares_conversation_with(p_user_id) then
    raise exception 'You can only block people you have talked with.' using errcode = '42501';
  end if;
  insert into public.user_blocks (blocker_id, blocked_id) values (auth.uid(), p_user_id)
  on conflict do nothing;
end;
$$;

create or replace function public.unblock_user(p_user_id uuid)
returns void
language sql security definer set search_path = public, pg_temp
as $$
  delete from public.user_blocks where blocker_id = auth.uid() and blocked_id = p_user_id;
$$;

create or replace function public.list_my_blocks()
returns table (user_id uuid, display_name text, blocked_at timestamptz)
language sql stable security definer set search_path = public, pg_temp
as $$
  select block.blocked_id, coalesce(person.display_name, 'Deleted account'), block.created_at
  from public.user_blocks block
  left join public.users person on person.id = block.blocked_id
  where block.blocker_id = auth.uid()
  order by block.created_at desc;
$$;

-- Same as 0018, without conversations with people the signed-in person blocked.
create or replace function public.list_my_messages()
returns table (id uuid, conversation_id uuid, booking_id uuid, sender_id uuid, participant_id uuid, participant_name text, body text, created_at timestamptz, unread boolean)
language sql stable security definer set search_path = public, extensions, pg_temp
as $$
  select distinct on (c.id)
    coalesce(m.id, c.id), c.id, c.booking_id, coalesce(m.sender_id, auth.uid()), other.user_id, u.display_name,
    coalesce(m.body, 'Start a conversation about this booking.'), coalesce(m.created_at, c.created_at),
    (m.id is not null and coalesce(rs.last_read_at, '-infinity'::timestamptz) < m.created_at and m.sender_id <> auth.uid())
  from public.conversations c
  join public.conversation_members mine on mine.conversation_id = c.id and mine.user_id = auth.uid()
  join public.conversation_members other on other.conversation_id = c.id and other.user_id <> auth.uid()
  join public.users u on u.id = other.user_id
  left join public.messages m on m.id = (select latest.id from public.messages latest where latest.conversation_id = c.id order by latest.created_at desc limit 1)
  left join public.conversation_read_state rs on rs.conversation_id = c.id and rs.user_id = auth.uid()
  where public.messaging_actor_can_access(c.id)
    and not exists (
      select 1 from public.user_blocks block
      where block.blocker_id = auth.uid() and block.blocked_id = other.user_id
    )
  order by c.id, m.created_at desc nulls last;
$$;

revoke all on function public.users_blocked(uuid, uuid) from public, anon, authenticated;
revoke all on function public.shares_conversation_with(uuid) from public, anon, authenticated;
revoke all on function public.refuse_blocked_messages() from public, anon, authenticated;
revoke all on function public.check_report(text, text) from public, anon, authenticated;
revoke all on function public.report_message(uuid, text, text) from public, anon;
revoke all on function public.report_user(uuid, text, text) from public, anon;
revoke all on function public.block_user(uuid) from public, anon;
revoke all on function public.unblock_user(uuid) from public, anon;
revoke all on function public.list_my_blocks() from public, anon;
revoke all on function public.list_my_messages() from public, anon;

grant execute on function public.report_message(uuid, text, text) to authenticated;
grant execute on function public.report_user(uuid, text, text) to authenticated;
grant execute on function public.block_user(uuid) to authenticated;
grant execute on function public.unblock_user(uuid) to authenticated;
grant execute on function public.list_my_blocks() to authenticated;
grant execute on function public.list_my_messages() to authenticated;
