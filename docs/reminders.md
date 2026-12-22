# Appointment reminders

Clients get a reminder 24 hours and 2 hours before each **confirmed** appointment:

- a phone notification on every phone they are signed in on, or
- an email when they have no phone linked, notifications are off, or the notification fails.

The day-before reminder is skipped when the appointment was confirmed less than 3 hours ahead;
the 2-hour one still goes out. Clients turn reminders on or off in **Profile > Settings > Reminders**.
After booking, phones that have never been asked show **Turn on reminders**.

## How it works

| Part                                                         | Where                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------ |
| Phone addresses, on/off setting, sent record                 | `supabase/migrations/0028_appointment_reminders.sql`         |
| Sender (runs every 15 minutes)                               | `supabase/functions/send-reminders/`                         |
| Schedule                                                     | `supabase/snippets/reminder-schedule.sql` (run once by hand) |
| App: linking the phone, Settings switch, offer after booking | `src/notifications/`, `src/components/reminder-settings.tsx` |

Each reminder is recorded before it is sent, so nobody gets the same one twice, even if two runs
overlap. A reminder that cannot be sent (for example, email is not set up yet) is not retried.

## Turning it on online (one time)

1. Apply update 0028 (`npx supabase db push`).
2. Phone notifications need push credentials in Expo:
   - **iPhone:** an Apple Developer account. `eas credentials` creates the push key.
   - **Android:** a Firebase project. Upload its service account key in `eas credentials`, and add
     `google-services.json` to the app (`android.googleServicesFile` in `app.json`).
3. Optional, for the email fallback: a [Resend](https://resend.com) account with a verified
   sending domain.
4. Set the function's secrets (never commit them):
   ```sh
   npx supabase secrets set REMINDER_CRON_SECRET=<a random value of 32+ characters>
   npx supabase secrets set RESEND_API_KEY=<key> REMINDER_EMAIL_FROM="Fade Society <reminders@your-domain>"
   # Only if Expo push security is turned on for the project:
   npx supabase secrets set EXPO_ACCESS_TOKEN=<token>
   ```
5. Deploy the sender: `npx supabase functions deploy send-reminders --no-verify-jwt`.
   It refuses every call that lacks `REMINDER_CRON_SECRET`.
6. Run `supabase/snippets/reminder-schedule.sql` in the SQL editor, with the project address and the
   same secret filled in.

## Checking it

- Each run answers with counts: `{"due":…, "pushed":…, "emailed":…, "notSent":…}`. In the dashboard:
  **Edge Functions > send-reminders > Logs**, and `select * from cron.job_run_details order by start_time desc limit 5;`.
- Sent reminders: `select * from booking_reminders order by sent_at desc;`.
- To stop all reminders: `select cron.unschedule('send-appointment-reminders');`.
