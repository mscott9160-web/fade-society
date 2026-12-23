# Pre-launch security review, 22 December 2026

A read-only review of the database updates (0001 to 0032), the reminder sender, the app code, the
local auth settings and the runbooks. Fixes are in update `0034_security_review_fixes.sql` and the
app, with tests in `tests/database/security-fixes.test.ts`.

## Fixed in code

| Severity               | What was wrong                                                                                                                                | Fix                                                                                                                                                   |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Critical (online only) | Before update 21, the message read rule compared a column with itself, so anyone in one conversation could read every message.                | Already fixed by update 21. **Apply update 21 before anyone real uses the online database.**                                                          |
| High                   | A barber could book their own times, mark them completed straight away and review themselves, again and again.                                | No booking or reviewing your own shop; completed and no-show only once the visit has started; a rating counts each client once (their latest review). |
| Medium                 | One account could hold a barber's whole calendar with waiting requests, and a blocked person could still book.                                | At most 2 waiting requests per barber and 5 in total; blocked people can't book.                                                                      |
| Medium                 | The moderation runbook said to delete abusive users from the dashboard, which fails for anyone who has sent a message and skips the clean-up. | `docs/reports.md` now says ban first, then run `delete_account_as_team` (update 35).                                                                  |
| Medium                 | Weak sign-in settings: 6-character passwords, a reset code that lasts an hour.                                                                | Passwords of at least 10 characters (app and `config.toml`); the reset code lasts 15 minutes.                                                         |
| Low                    | An empty name fell back to the start of the email address, shown to barbers and on reviews; names had no length limit.                        | The app requires a name of 2 to 40 characters; the database falls back to "Client" and keeps 40 characters.                                           |
| Low                    | A client could move a confirmed appointment and it stayed confirmed.                                                                          | Moving a confirmed appointment sends it back to the barber to confirm.                                                                                |
| Low                    | An applicant could change a pending application after the team checked it, and the unchecked details were approved. | Approval needs the "sent" time the team checked; a re-sent application is refused (update 37). |
| Low                    | A tapped notification could open any screen.                                                                                                  | Only the Bookings screen.                                                                                                                             |
| Low                    | Some older functions could still be called by signed-out visitors (each checked the user, so nothing leaked).                                 | Signed-out visitors can call no database function; new ones start the same way.                                                                       |

## Settings only you can change (online project, before launch)

In the Supabase dashboard for the online project:

1. **Authentication > Sign In / Providers > Email:** turn on **Confirm email**.
2. **Authentication > Policies (or Passwords):** minimum password length **10**, and turn on
   leaked-password protection if your plan offers it.
3. **Authentication > Emails > Reset password:** paste the template from
   `supabase/templates/recovery.html` (it now says 15 minutes), and set the code expiry to **900**
   seconds.
4. **Authentication > Attack Protection:** turn on CAPTCHA for sign-up and password reset when the
   web address is ready.
5. **Expo push security:** in the Expo dashboard, require an access token to send notifications.
6. Before launch, ban or delete the demo owner and admin accounts from
   `docs/barber-side-live-validation.md`, and hide the demo shop.

## Still open

- Two barbers with the same name approved at the same moment can clash on their link name. The
  team approves one at a time, so this is unlikely.

## Checked and found clean

Row-level security on every table; every security-definer function's sign-in and ownership
checks, search path and grants (latest version of each); no dynamic SQL; double booking (now also
under load, `npm run test:load`); account deletion; the reminder sender's secret check; the app
bundle holds only the public URL and anon key.
