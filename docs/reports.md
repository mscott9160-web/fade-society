# Reports and blocking

Anyone in a conversation can report the other person or one of their messages, and can block them.
Apple and Google require this wherever people can message each other, and Apple expects reports to
be acted on within 24 hours.

## What people can do

- **Report a message:** press and hold it on a phone, or use the **Report** link under it on the web.
- **Report or block a person:** the **Report** button at the top of a conversation.
- **Block:** the other person can no longer send them messages and they can no longer send any
  either. The conversation leaves the blocker's inbox. The blocked person is not told.
- **Unblock:** **Profile > Settings > Blocked people**.

People can only report or block someone they share a conversation with.

## Reviewing reports

Reports are stored in the `reports` table. The app cannot read them; open them in the Supabase
dashboard (**Table Editor > reports**) or the SQL editor:

```sql
select created_at, reason, details, message_body, reporter_id, reported_user_id
from reports where status = 'open' order by created_at;
```

`message_body` is a copy of the reported message, kept even if the message is later deleted.
Once handled, set `status` to `resolved`:

```sql
update reports set status = 'resolved' where id = '<report id>';
```

To remove an abusive account, delete the user in **Authentication > Users**. That runs the same
clean-up as account deletion.
