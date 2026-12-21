-- Load every message in one conversation, oldest first, with who sent each one.
-- list_my_messages only returns the newest message per conversation (for the inbox),
-- so before this the app could never show a conversation's history.
create or replace function public.list_conversation_messages(p_conversation_id uuid)
returns table (id uuid, conversation_id uuid, booking_id uuid, sender_id uuid, participant_id uuid, participant_name text, body text, created_at timestamptz, unread boolean)
language plpgsql stable security definer set search_path = public, extensions, pg_temp
as $$
#variable_conflict use_column
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception using errcode = '42501', message = 'Authentication required'; end if;
  if not public.messaging_actor_can_access(p_conversation_id) then raise exception using errcode = '42501', message = 'Conversation access denied'; end if;
  -- The newest 500 messages, shown oldest first.
  return query
    select recent.* from (
      select m.id, c.id as conversation_id, c.booking_id, m.sender_id, other.user_id as participant_id,
        u.display_name as participant_name, m.body, m.created_at,
        (m.sender_id <> actor and coalesce(rs.last_read_at, '-infinity'::timestamptz) < m.created_at) as unread
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      join public.conversation_members other on other.conversation_id = c.id and other.user_id <> actor
      join public.users u on u.id = other.user_id
      left join public.conversation_read_state rs on rs.conversation_id = c.id and rs.user_id = actor
      where c.id = p_conversation_id
      order by m.created_at desc, m.id desc
      limit 500
    ) recent
    order by recent.created_at, recent.id;
end; $$;

revoke all on function public.list_conversation_messages(uuid) from public;
grant execute on function public.list_conversation_messages(uuid) to authenticated;
