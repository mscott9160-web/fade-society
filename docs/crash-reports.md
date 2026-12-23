# Crash reports

When the app crashes, it sends a short report to our own database (update
`0036_crash_reports.sql`). There's no outside service or account. Demo mode sends nothing.

## What is sent

- The error message and stack trace, with email addresses and long numbers (phones, cards)
  replaced by `[email]` and `[number]`.
- iOS, Android or web, and the app version.
- Who was signed in (their user id), or nobody for crashes before sign-in.
- Whether the app had to close (`fatal`).

Each distinct error is sent once per app session. The database keeps at most 20 an hour per person
and 200 an hour from signed-out phones, so a crash loop can't fill it.

When a screen crashes, people see "Something went wrong" with a **Try again** button instead of a
blank screen.

## Reading them

In the Supabase dashboard, **SQL Editor**:

```sql
-- This week's crashes, most common first.
select message, platform, app_version, count(*) as times, count(distinct user_id) as people,
       max(created_at) as last_seen, bool_or(fatal) as closed_app
  from app_errors
 where created_at > now() - interval '7 days'
 group by message, platform, app_version
 order by times desc;

-- The full detail of one.
select * from app_errors where message like '%<words from the message>%' order by created_at desc limit 5;
```

Check this at the start of each session once the app is live (roadmap, Q4). Delete reports older
than 90 days, which the privacy policy should say:

```sql
delete from app_errors where created_at < now() - interval '90 days';
```

## Later

A service such as Sentry gives grouping, alerts and readable stack traces from release builds. It
needs an account and a build change, so it can replace this when the app has real users.
