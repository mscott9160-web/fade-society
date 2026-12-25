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

To stop an abusive account, **ban it first**: **Authentication > Users**, open the user, **Ban
user**. That signs them out and stops new sign-ins straight away, and keeps the evidence.

To remove the account for good, run this in the **SQL Editor** (never delete the user from
**Authentication > Users**: that skips the clean-up and fails for anyone who has sent a message):

```sql
select delete_account_as_team('<user id>', 'Why, in a few words');
```

It does what deleting an account in the app does, and also cancels a barber's upcoming
appointments and frees those times. The reason is kept in `audit_events`
(`account_deleted_by_team`). It refuses if the person is the only owner of a shop with other
members; make someone else an owner first. Tell the affected clients their appointment was
cancelled. They could sign up again with the same email, so keep the ban in mind if they return.

If they were a barber with a profile photo, also delete it: **Storage > barber-photos**, open the
folder named with their user id, and delete `profile`. Run this first to see whether there is one:

```sql
select name from storage.objects where bucket_id = 'barber-photos' and name like '<user id>/%';
```
