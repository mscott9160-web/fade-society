# Barber applications

Barbers can't make themselves visible. They create a normal account, then apply from
**Profile → Are you a barber?** They give:

- the shop's name, address and phone number;
- their services and prices;
- optionally, a specialty, an Instagram or portfolio link, and a note.

The team checks each application by hand and approves or declines it. Until it's approved, the
person stays a client and never appears in Find. Database update `0032_barber_applications.sql`
adds this.

## What to check

Aim to reply within 2 working days (the app tells applicants this).

1. **Call the phone number.** Confirm the person, the shop and that they cut there.
2. **Look up the shop.** Check its address on a map, and its Google or Yelp listing if it has one.
3. **Look at the portfolio link,** if given. Recent work, and the name matches.
4. **Check the licence where the state requires one.** For example, Texas lists licensed
   barbers on the TDLR website. Search by name.
5. **Check the time zone matches the address.** It comes from the applicant's phone, so someone
   applying while travelling sends the wrong one. Fix it before approving:
   `update public.barber_applications set time_zone = 'America/Chicago' where id = '<id>';`
6. **Read the services and prices.** Nothing offensive and nothing that isn't a haircut service.

## Reading the queue

In the Supabase SQL editor:

```sql
select a.id, a.submitted_at, u.display_name, a.shop_name, a.shop_address, a.phone,
       a.portfolio_url, a.specialty, a.services, a.note, a.time_zone
from public.barber_applications a
join public.users u on u.id = a.user_id
where a.status = 'pending'
order by a.submitted_at;
```

Before approving, check whether the shop is already on Fade Society:

```sql
select id, name, address from public.studios where name ilike '%crown%';
```

## Approving

Copy the application's `submitted_at` from the queue when you start checking it. Approval needs
it: if the applicant changes and re-sends the application while you check, approval is refused,
and you check the new details and use the new time.

A new shop (this creates the shop with the applicant's services):

```sql
select public.approve_barber_application('<application id>', '<submitted_at>');
```

Joining a shop that is already listed (it keeps that shop's services):

```sql
select public.approve_barber_application('<application id>', '<submitted_at>', '<studio id>');
```

The next time the barber opens the app, the Apply screen shows "You're approved" and sends them
to set their weekly hours. Until they set hours, clients see "No open times in the next 2 weeks".
The app doesn't email them yet, so send a short note to say they're approved.

## Declining

The reason is shown to the applicant, who can fix the details and send it again. Keep it short
and say what would change your mind:

```sql
select public.decline_barber_application('<application id>',
  'We couldn''t reach you on that number. Please check it and send again.');
```

Approving, declining and every application sent are recorded in `audit_events`.

## Privacy

Phone numbers and notes are only for checking. They are never shown to clients. Deleting an
account deletes its application.
