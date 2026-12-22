# Reviews

Clients rate a visit from 1 to 5 stars, with an optional comment (up to 500 characters), once the
barber marks the appointment **completed**. Database update `0030_reviews.sql` adds it.

## How it works

- **One review per visit.** Only the client who booked it can write it, and they can change it
  later from Bookings ("Change review").
- **Shown on the barber's page** to signed-in people, newest first, with the reviewer as a first
  name and initial ("Jamie R."). The barber card and page show the average and the number of
  reviews, for example "4.6 stars (12 reviews)". Barbers with no reviews show no rating at all;
  the live app never shows sample ratings.
- **Barbers reply** from Profile → Reviews. The reply is public, and they can edit or remove it.
- **Barbers can't delete or change reviews.** They can report one (spam, harassment,
  inappropriate, safety, other). Reports land in the `reports` table with `review_id` set, next to
  message and person reports (see [reports.md](reports.md)).
- **Deleting an account deletes that person's reviews** and the barber's average updates.

## Hiding a review

Read open review reports in the Supabase SQL editor:

```sql
select r.created_at, r.reason, r.message_body as review, r.details, r.review_id
from public.reports r
where r.review_id is not null and r.status = 'open'
order by r.created_at;
```

If the review breaks the rules, hide it (it disappears from the barber's page and stops counting
towards the average), then close the report:

```sql
update public.reviews set hidden = true where id = '<review_id>';
update public.reports set status = 'resolved' where review_id = '<review_id>';
```

To show it again, set `hidden = false`. Keep a short note of the decision in `reports.details`
if useful.
