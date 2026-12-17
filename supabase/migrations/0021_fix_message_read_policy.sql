-- Qualify the outer conversation_id explicitly in the message read policy.
drop policy if exists messages_read_member on public.messages;

create policy messages_read_member
  on public.messages
  for select
  to authenticated
  using (
    exists (
      select 1
        from public.conversation_members member
       where member.conversation_id = messages.conversation_id
         and member.user_id = auth.uid()
    )
  );
