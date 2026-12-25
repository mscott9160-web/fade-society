# Fade Society

> Mobile-first barber discovery and booking for customers, barbers, studio owners, and platform administrators.

Fade Society is a cross-platform product prototype built with Expo, React Native, TypeScript, and Expo Router. It demonstrates a complete customer booking journey while laying out the architecture for a multi-role marketplace.

This project demonstrates product thinking as well as implementation: typed domain models, booking state transitions, local double-booking protection, accessibility-aware UI, a Supabase schema, and a clear path from demo state to server-authoritative operations.

The project demonstrates a complete customer booking journey while laying out the architecture for a multi-role marketplace serving customers, barbers, studio owners, and platform administrators.

## Product Demo

The current demo supports:

- Browse barbers
- View a barber profile
- Select a service
- Select an available time
- Review appointment details
- Submit a booking request
- View confirmation details
- Reschedule, cancel, and restore demo bookings
- View a sample studio conversation
- Switch between light and dark themes and larger text

With a Supabase project configured, the app adds sign-in, live booking, booking-linked messaging, and a provider workspace (today view, booking decisions, availability) for barber and studio accounts. Neither mode processes payments.

## Technical Highlights

- Expo SDK 57 and React Native
- TypeScript domain models for users, studios, barbers, services, availability, bookings, and messages
- Expo Router navigation for iOS, Android, and web
- Shared typed application store with validated local state
- Booking status transitions and local double-booking protection
- Accessibility labels and selected/disabled states across the primary flow
- Vitest contract and domain tests
- ESLint and TypeScript quality gates
- Supabase/PostgreSQL schema and a designed transactional booking RPC with an idempotency key; local demo state is the default, and `EXPO_PUBLIC_DATA_MODE=supabase` switches to the live backend
- EAS development build configuration for iOS

## Why it exists

Independent barbers and studios need a focused way to present services, availability, and conversations without forcing customers through a generic scheduling flow. Fade Society explores that experience from discovery through confirmation, while keeping marketplace roles and operational concerns visible in the architecture.

## Architecture

The authoritative Expo Router tree is `src/app`.

```text
src/
  app/                 Screens and route modules
  components/          Shared navigation and UI components
  data/                Repository interfaces and backend contracts
  domain/              Typed models, catalog data, and date utilities
  state/               Local demo store and booking mutations
supabase/
  migrations/          PostgreSQL schema and booking RPC scaffold
  functions/           Edge Function contract scaffolding
tests/                 Domain and repository contract tests
docs/                  Production roadmap and phase notes
```

## Run Locally

Install dependencies:

```powershell
npm install
```

To opt into the future Supabase adapter, copy `.env.example` to `.env.local` and fill in the public project values. Without `EXPO_PUBLIC_DATA_MODE=supabase`, the app stays in local demo mode.

Start the web preview:

```powershell
npm run web
```

Start the iOS development client over LAN:

```powershell
npx expo start --dev-client --lan --clear --port 8081
```

The iOS development build must be installed on the registered device before using the development-client command. The app is not currently intended for Expo Go because the project uses a custom development build workflow.

## Supabase Onboarding

The Supabase schema is an onboarding scaffold. The seed is catalog-first and safe to rerun; it does not create Auth users and does not contain service-role credentials.

### SQL Editor Order

In the Supabase Dashboard, open **SQL Editor** and run these scripts in this exact order:

1. `supabase/migrations/0001_initial_schema.sql` through `supabase/migrations/0039_barber_photos.sql`
2. `supabase/seed.sql`

Use the Supabase CLI migration workflow for a linked project: `npx supabase db push`. The migration range currently extends through `0039_barber_photos.sql` and includes auth profile provisioning, provider authorization, messaging (including full conversation history), availability management (weekly hours, days off and single extra times), customer cancellation/rescheduling, account deletion, personal booking links, appointment reminders (set up with [docs/reminders.md](docs/reminders.md)), reporting and blocking ([docs/reports.md](docs/reports.md)), reviews after a completed visit ([docs/reviews.md](docs/reviews.md)), search details for Find (each barber's next open time and services), barber applications checked by the team ([docs/barber-applications.md](docs/barber-applications.md)), bookings for one barber taking turns so the gap between appointments holds under load (`npm run test:load`), the fixes from the pre-launch security review ([docs/security-review.md](docs/security-review.md)), a team-only account removal for moderation ([docs/reports.md](docs/reports.md)), crash reports kept in our own database ([docs/crash-reports.md](docs/crash-reports.md)), a weekly summary for the team ([docs/weekly-summary.md](docs/weekly-summary.md)), and barber profile photos in Supabase Storage (bucket `barber-photos`, one public photo per barber, 5 MB, JPEG, PNG or WebP). Store listing drafts are in [docs/store-listing.md](docs/store-listing.md). The seed creates two studios and four services immediately. It also contains a guarded provider setup block that does nothing until the matching Auth user exists. On reruns, existing availability slot state is preserved so a booked slot is never reopened by the seed. See [docs/incident-runbook.md](docs/incident-runbook.md) for verification and escalation procedures. To bring the online database up to date, follow [docs/update-day.md](docs/update-day.md); `npm run rehearse:upgrade` rehearses it locally first.

### Auth User and Provider Profile

After the SQL scripts finish, open **Authentication > Users** and create a user manually:

- Email: `barber.demo@example.com`
- Password: use a local-only password managed in the dashboard
- Confirm the email if the project requires email confirmation for sign-in

Do not add this user with SQL and do not use a service-role key in the app. The profile trigger creates the corresponding `public.users` row with the default `customer` role. Rerun `supabase/seed.sql` after creating the user; its guarded block then changes that row to `barber`, adds the downtown studio membership, creates the barber record, and adds future availability slots. Verify the result in **Table Editor** under `users`, `studio_memberships`, `barbers`, and `availability_slots`.

For a different provider email, change the email lookup and display name in the guarded block of `supabase/seed.sql` before running it. The provider UUID is always taken from the existing Auth user, so the seed never guesses or creates an `auth.users` record. Customer accounts can be created through the normal Auth flow; their profile is provisioned by the same trigger.

### Local Supabase Environment

Copy the example file and fill it with the public values shown in **Project Settings > API**:

```powershell
Copy-Item .env.example .env.local
```

Set these values in `.env.local`:

```dotenv
EXPO_PUBLIC_DATA_MODE=supabase
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
```

Only use the project URL and publishable/anon key in the Expo client. Never place `service_role`, secret keys, database passwords, or the `.p8` App Store Connect key in `.env.local` or any app file. Keep `.env.local` uncommitted; it is ignored by git.

### Run With Supabase

From the repository root:

```powershell
npm install
npx expo start --dev-client --lan --clear --port 8081
```

Install the iOS development build on the registered device, then open the project from the development client. The app uses local demo data unless `EXPO_PUBLIC_DATA_MODE=supabase` is set. The Supabase adapter and live booking flow remain scaffolding, so use the local mode for the complete demo journey.

## Quality Checks

```powershell
npm test -- --run
npm run test:database   # needs Docker; also runs on GitHub
npm run lint
npm run format:check
npx tsc --noEmit
npx expo export --platform ios --clear
```

### Phone tests

The `Phone tests` workflow builds the app and runs the [Maestro](https://maestro.mobile.dev) flows in `.maestro/` on an Android emulator and an iOS simulator for every pull request. They use demo data only. Screenshots are attached to each run. Known issues and fixes are in [docs/phone-testing-log.md](docs/phone-testing-log.md).

## Demo Walkthrough

1. Open Home or Explore.
2. Select a barber.
3. Select a service and available time.
4. Review and submit the booking request.
5. Open Bookings to reschedule or cancel.
6. Open Messages to contact the studio or report a problem.
7. Open Settings for dark mode and larger text.

## Project Status

Fade Society is an internal demo and architecture foundation, not a public production marketplace.

### Progress Tracker

**Overall status:** Active development | Internal demo

| Area | Status | Progress |
| --- | --- | --- |
| Customer booking journey | In progress | Core discovery, booking, confirmation, messaging, cancellation, and recovery flows are demonstrated. |
| Demo safety and accessibility | In progress | Local demo labeling, resettable seed data, persistence recovery, and primary-flow accessibility are in place. VoiceOver, TalkBack, Dynamic Type, and contrast audit remain. |
| Backend and authentication | In progress | Supabase schema, authorization scaffolding, repository contracts, and booking RPC scaffolding are available. Live adapters, authentication, and server enforcement remain. |
| Provider and manager operations | Planned | Barber Today, availability management, studio overview, team, utilization, cancellations, and reports remain. |
| Payments and marketplace operations | Planned | Payments, refunds, payouts, disputes, reconciliation, and financial audit tools remain. |
| Production release | Planned | Monitoring, protected CI/CD, security scanning, store readiness, closed beta, and rollout gates remain. |

**What stakeholders can review now:** the customer booking experience, the architecture direction, the documented release gates, and the known limitations of the local demo.

**What is not represented as complete:** live bookings, real users, production authorization, payments, provider operations, analytics, or public marketplace readiness.

For detailed milestones and exit criteria, see [docs/production-roadmap.md](docs/production-roadmap.md).

The next production milestones are:

1. Connect the Supabase schema and authentication.
2. Replace local booking mutations with server-authoritative transactions.
3. Add barber and studio-owner operational dashboards.
4. Add payments, notifications, support operations, monitoring, and release automation.

See [docs/production-roadmap.md](docs/production-roadmap.md) for the full release plan.

## Portfolio context

Built by [Myles B. Scott](https://github.com/mscott9160-web) as an end-to-end product and mobile engineering project. The repository is intentionally transparent about what is implemented in the demo and what still needs production infrastructure, payments, monitoring, and real-device validation.

## License

See [LICENSE](LICENSE).
