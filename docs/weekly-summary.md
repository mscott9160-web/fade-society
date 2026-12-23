# Weekly summary

One query for the weekly check-in with the pilot barbers, and for the start of each working
session once the app is live (update `0038_weekly_summary.sql`). In the Supabase dashboard, **SQL
Editor**:

```sql
select * from weekly_summary();      -- the last 7 days
select * from weekly_summary(30);    -- the last 30 days
```

It shows counts only, with no names, messages or contact details, so it's safe to paste into notes.

| Area     | Measure                                        | What to do about it                                                                                   |
| -------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| people   | new accounts                                   | Growth. Compare week to week.                                                                         |
| people   | barbers taking bookings                        | Active barber profiles.                                                                               |
| people   | barber applications waiting                    | Check them: [barber-applications.md](barber-applications.md).                                         |
| bookings | requests made                                  | Demand. Requests made in the period, whenever the appointment is.                                     |
| bookings | requests still waiting for the barber          | High means barbers aren't answering. Nudge them.                                                      |
| bookings | appointments in the period                     | Appointments whose time fell in the period.                                                           |
| bookings | completed, no-shows, cancelled, declined       | No-shows and late cancels are what deposits would fix (2028 plan).                                    |
| bookings | past but never marked completed or no-show     | Barbers forgetting to close visits. Clients can't review until they do.                               |
| reviews  | new reviews, average stars of new reviews      | Quality. Read any low ones.                                                                           |
| safety   | reports made, reports not yet resolved         | Handle them: [reports.md](reports.md).                                                                |
| safety   | hours the oldest unresolved report has waited  | Apple expects reports handled within 24 hours.                                                        |
| app      | crashes, people who had a crash, closed the app | Read the details: [crash-reports.md](crash-reports.md). Fix booking problems first.                   |
