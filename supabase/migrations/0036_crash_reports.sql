-- Crash reports from the app, kept in our own database (no outside service or account needed).
-- The team reads them in the SQL editor; see docs/crash-reports.md. The app strips email
-- addresses and long numbers before sending, and this function cuts every field to size.

create table public.app_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  message text not null,
  stack text,
  screen text,
  platform text not null check (platform in ('ios', 'android', 'web')),
  app_version text,
  fatal boolean not null default false,
  created_at timestamptz not null default now()
);
create index app_errors_created_at on public.app_errors (created_at desc);
alter table public.app_errors enable row level security;
-- No policies: written only through report_app_error, read only by the team.

create or replace function public.report_app_error(
  p_message text,
  p_platform text,
  p_stack text default null,
  p_screen text default null,
  p_app_version text default null,
  p_fatal boolean default false
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  reporter uuid := auth.uid();
begin
  if p_message is null or length(trim(p_message)) = 0 or p_platform not in ('ios', 'android', 'web') then
    return;
  end if;
  -- Limits keep a crash loop or a bad actor from filling the table: 20 an hour per signed-in
  -- person, and 200 an hour in total from signed-out phones (crashes before sign-in matter too).
  if reporter is not null then
    if (select count(*) from public.app_errors
         where user_id = reporter and created_at > now() - interval '1 hour') >= 20 then
      return;
    end if;
  elsif (select count(*) from public.app_errors
          where user_id is null and created_at > now() - interval '1 hour') >= 200 then
    return;
  end if;

  insert into public.app_errors (user_id, message, stack, screen, platform, app_version, fatal)
  values (
    reporter,
    left(trim(p_message), 500),
    left(p_stack, 4000),
    left(p_screen, 200),
    p_platform,
    left(p_app_version, 40),
    coalesce(p_fatal, false)
  );
end;
$$;

revoke all on function public.report_app_error(text, text, text, text, text, boolean) from public;
-- The one function signed-out callers may use (update 34 removed the rest).
grant execute on function public.report_app_error(text, text, text, text, text, boolean) to anon, authenticated;
