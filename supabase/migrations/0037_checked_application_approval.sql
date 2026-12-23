-- Approving a barber application now needs the "sent" time the team saw while checking it. If the
-- applicant changed and re-sent it after that, approval is refused, so details nobody checked
-- (a new shop, phone or prices) can't go live. From the security review, 22 Dec 2026.

-- The approval itself is unchanged; it moves behind the check.
alter function public.approve_barber_application(uuid, uuid) rename to approve_checked_application;
revoke all on function public.approve_checked_application(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.approve_barber_application(
  p_application_id uuid,
  p_checked_version timestamptz,
  p_studio_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  sent_at timestamptz;
begin
  -- Held until the approval finishes, so it can't be re-sent in between.
  select submitted_at into sent_at
    from public.barber_applications
   where id = p_application_id and status = 'pending'
   for update;
  if not found then
    raise exception 'No pending application with that id.' using errcode = 'P0002';
  end if;
  if p_checked_version is null or sent_at <> p_checked_version then
    raise exception using errcode = '22023', message = format(
      'This application was changed after you checked it (sent again at %s). Check it again, then approve with that time.',
      sent_at);
  end if;
  return public.approve_checked_application(p_application_id, p_studio_id);
end;
$$;

revoke all on function public.approve_barber_application(uuid, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.approve_barber_application(uuid, timestamptz, uuid) to service_role;
