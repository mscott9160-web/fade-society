# Privacy policy and terms: drafts

- [privacy-policy.md](privacy-policy.md)
- [terms-of-service.md](terms-of-service.md)

Both are **first drafts written from what the app actually does**, as of the code on 22 Dec 2026.
They are not legal advice. Have a lawyer review them before launch. A one-off review of a small
app's policy and terms is typically a fixed fee. Both app stores require a privacy policy web
address before an app can be published.

## Decisions to make before launch

Fill these into the [square brackets] in both files.

| Placeholder                              | What to decide                                         | Notes                                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| [legal name of the business]             | Who runs Fade Society                                  | Your own name as a sole proprietor, or an LLC. An LLC keeps the business separate from your personal assets. Ask the lawyer. |
| [mailing address]                        | A postal address for legal notices                     | A PO box or registered agent address works if you don't want to publish your home address.                                   |
| [privacy contact email], [support email] | Where people write to you                              | For example privacy@ and support@ on the Fade Society web address, once you have it (roadmap: 2 April). One inbox is fine.   |
| [web address]                            | The app's web address                                  | Needed for the privacy policy link and /delete-account in the store listings.                                                |
| [18]                                     | The age when parent permission is no longer needed     | 18 is the usual choice. The minimum age to use the app is 13 either way.                                                     |
| [state], [county, state]                 | Which state's law applies, and where disputes go       | Usually where you or your business are based.                                                                                |
| Arbitration                              | Whether to require arbitration and waive class actions | Common in US apps, but it has trade-offs. A lawyer decision. This draft leaves it out.                                       |
| [24 hours]                               | How fast you review reports                            | Matches docs/reports.md. Only promise what you can keep.                                                                     |
| [Resend]                                 | Whether reminder emails are switched on                | Remove the row if you don't set up Resend.                                                                                   |
| [web host]                               | Where the web app is hosted                            | For example Vercel. Add once chosen.                                                                                         |
| [region]                                 | Where the Supabase database runs                       | Shown in the Supabase dashboard under Project Settings.                                                                      |
| [number] days                            | How long backups keep deleted data                     | Depends on the Supabase plan (none on Free, 7 days on Pro).                                                                  |
| [date of launch]                         | When the documents take effect                         |                                                                                                                              |

## Keeping them true

These documents describe the app. When a feature changes what data is collected or who sees it,
update the privacy policy in the same pull request. Examples are adding payments, photos, location
or analytics, or a new service provider. Things to update now if they change:

- **Payments:** the policy says Fade Society takes no payments. Adding Stripe or similar means new
  sections in both documents.
- **Analytics or crash reporting:** the policy says there's none. Adding Sentry, PostHog or
  similar must be listed, and may change the app store privacy labels.
- **Location:** the policy says it isn't collected. "Near me" search would change that.

## Still to build after review

- Built: pages at `/privacy` and `/terms`, readable signed in or out, with links on the sign-up
  screen and in Settings. They show these files, with a "Draft, not yet in effect" banner. After
  editing either file, run `node scripts/legal-documents.mjs` (a test fails until you do). When the
  final text is approved, set `LEGAL_STATUS` to `"final"` in `src/legal/status.ts`.
- The privacy policy web address in the App Store Connect and Google Play listings, next to
  `/delete-account`.
- The App Store privacy "nutrition label" and Google Play Data safety form. Answer them from the
  "What we collect" section: contact info (email, and phone for barbers), user content (messages,
  reviews), identifiers (user ID, notification token). Nothing is used for tracking.
