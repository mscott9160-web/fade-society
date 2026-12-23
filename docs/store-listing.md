# Store listings: drafts

Drafts for the App Store and Google Play, written from what the app does now (23 Dec 2026). Fill
in the [square brackets], check each store's current limits when you enter them, and update this
file when the app changes. Nothing here needs a developer account to prepare.

## Basics

| Field                  | Draft                                                                         |
| ---------------------- | ----------------------------------------------------------------------------- |
| App name               | Fade Society                                                                  |
| Subtitle (Apple, 30)   | Book your barber in seconds                                                   |
| Short description (Google, 80) | Find a barber, see real open times, book and message, all in one app. |
| Category               | Lifestyle (or Business; Lifestyle is where clients look)                     |
| Price                  | Free                                                                          |
| Support URL            | [web address]/support or an email page                                        |
| Privacy policy URL     | [web address]/privacy                                                         |
| Account deletion URL   | [web address]/delete-account                                                  |
| Keywords (Apple, 100)  | barber,haircut,fade,barbershop,booking,appointment,beard,cut,salon,grooming  |

## Description

> Finding a good barber in a new city shouldn't take a week of DMs.
>
> Fade Society shows barbers near you with their real open times, prices and reviews from real
> clients. Pick a time that works, send a request, and your barber confirms it. You can message
> them about your cut before you go, and get a reminder before your appointment.
>
> **For clients**
> - Search by name, style, shop, area or service
> - See the next open time on every barber
> - Book in a few taps, and cancel or change up to 24 hours before
> - Message your barber
> - Reviews only from people who actually had the appointment
>
> **For barbers**
> - Set your weekly hours, breaks and days off once; open times appear on their own
> - Confirm or decline requests, and keep a gap between appointments
> - Share your own booking link with your regulars
> - Reply to reviews
>
> Fade Society doesn't take payments. You pay your barber directly, the way you do now.

## Screenshots

Take them from the demo data (no real people), on the largest iPhone size each store asks for and
on an Android phone. Suggested set, in order:

1. Find: barbers with their next open time ("Open times you can book").
2. A barber's page: services, prices, reviews.
3. Picking a time and booking.
4. Bookings: an upcoming appointment with Change and Cancel.
5. Messages with a barber.
6. Barber side: Today, with requests to confirm.
7. Barber side: weekly hours.

## Age rating answers

No violence, sexual content, gambling, drugs or mature themes. **User-generated content: yes**
(messages and reviews) with reporting and blocking, which both stores ask about. Expect 12+ on
Apple and Teen or Everyone on Google, matching the minimum age of 13 in the terms.

## Apple App Privacy answers ("nutrition label")

Tracking: **No.** Nothing is used for advertising or shared with data brokers.

| Data type                      | Collected | Linked to the person | Used for                    |
| ------------------------------ | --------- | -------------------- | --------------------------- |
| Name                           | Yes       | Yes                  | App functionality           |
| Email address                  | Yes       | Yes                  | App functionality           |
| Phone number (barbers only)    | Yes       | Yes                  | App functionality (checking applications) |
| Other user content (messages, reviews, reports) | Yes | Yes       | App functionality           |
| User ID                        | Yes       | Yes                  | App functionality           |
| Device ID (notification token) | Yes       | Yes                  | App functionality           |
| Crash data                     | Yes       | Yes                  | App functionality (fixing crashes) |
| Photos (barbers' profile photo only) | Yes | Yes                  | App functionality           |
| Location, contacts, payment, browsing, search history | No | | |

## Google Play Data safety answers

- **Data shared with third parties:** No. Service providers acting for us (Supabase, Expo push,
  email sending) don't count as sharing.
- **Data collected:** personal info (name, email; phone for barbers), messages and other
  user-generated content, photos (barbers' profile photo), app info and performance (crash
  logs), device or other IDs (user ID, notification token).
- **Purposes:** app functionality, account management, fraud prevention and security (reports),
  analytics: **no**.
- **Encrypted in transit:** Yes.
- **People can request deletion:** Yes, in the app and at [web address]/delete-account.
- **Collection required or optional:** account data is required; reminders and barber
  applications are optional.

## App review notes and reviewer accounts

Reviewers need to sign in. Before submitting, create two accounts on the live app, with passwords
you keep in your password manager (never in this repository), and give them in the review notes:

- a **client** account with one upcoming and one completed appointment;
- a **barber** account, approved, with weekly hours set, so Today and requests show something.

Suggested notes:

> Fade Society connects clients with independent barbers. Sign in with the client account to
> search, book and message; with the barber account to see requests and set hours. Payments are
> made in person, not in the app. Users can report or block from any conversation and report
> reviews; reports are reviewed within [24 hours]. Account deletion: Profile > Settings > Delete
> account, or [web address]/delete-account.

## Before submitting

- [ ] Final privacy policy and terms published, and `LEGAL_STATUS` set to `"final"`.
- [ ] Online database updated (all migrations) and sign-in settings from
      [security-review.md](security-review.md) changed.
- [ ] Logo, icon and colours replaced (roadmap, Q2).
- [ ] Reviewer accounts created and tested on a phone.
- [ ] Google Play: closed test with 12 testers for 14 days, if your account needs it.
