# Update day: bringing the online database up to date

The online database has updates 1–20. The app on `master` needs every update through the latest
(0039 today). This page covers applying them in one sitting. Allow about an hour, at a quiet time.

Every step runs from the project folder on your computer. Nothing here needs me, but it's easier
with me alongside to read the output.

## The day before

1. **Rehearse it.** With Docker running and no local Supabase for this project running:

   ```sh
   npm run rehearse:upgrade
   ```

   This builds a local copy of the database at update 20 with realistic data: barbers, including
   two with the same name, bookings in every state, and messages. It then applies the remaining
   updates the same way the online push will, and checks:
   - nothing was lost;
   - everyone can still sign in;
   - the current app can read and change the old data;
   - the full database tests pass.

   It takes about a minute and deletes everything afterwards. It must end with
   `Rehearsal passed`. If it doesn't, stop here and bring me the output.

2. **Have the database password ready:** Supabase dashboard > **Project Settings > Database**.
   If you don't know it, reset it there. It's only needed for the commands below; never put it in
   a file in this project.

## On the day

### 1. Connect the command line to the online project (once)

```sh
npx supabase login
npx supabase link --project-ref <project ref>
```

The project ref is the part of the project's web address after `/project/`. `link` asks for the
database password.

### 2. Take a backup

```sh
mkdir ../fade-society-backups
npx supabase db dump --linked -f ../fade-society-backups/schema-before-update.sql
npx supabase db dump --linked --data-only -f ../fade-society-backups/data-before-update.sql
```

The backups go outside the project folder, so they can never be committed. Check that both files
exist and the data file isn't empty.

### 3. Check what the online database thinks it has

```sh
npx supabase migration list --linked
```

Two columns, Local and Remote:

- **Remote shows 0001 to 0020:** go to step 4.
- **Remote is empty or partial, but you know 1–20 were applied** (for example pasted into the SQL
  editor): record them as applied, without running them again, then list again:

  ```sh
  npx supabase migration repair --status applied 0001 0002 0003 0004 0005 0006 0007 0008 0009 0010 0011 0012 0013 0014 0015 0016 0017 0018 0019 0020 --linked
  ```

- **Remote shows something past 0020:** stop. Rerun the rehearsal starting from there, for example
  `npm run rehearse:upgrade -- --from 0025`, before going on.

### 4. Apply the updates

```sh
npx supabase db push --linked
```

It lists the updates it will apply (0021 onwards) and asks you to confirm. They go in order, so
update 21, which fixes who can read messages, goes first.

If one fails, the push stops at that update. The ones before it stay applied. Don't run anything
else; bring me the message. Once it's fixed, running `db push` again carries on from the failed
update.

### 5. Check it worked

```sh
npx supabase migration list --linked
```

Local and Remote should both end at the latest update. Then, in the dashboard's **SQL editor**:

```sql
-- Every barber has a booking link name.
select count(*) as barbers_without_link from barbers where handle is null;   -- expect 0
-- The photo storage exists.
select id, public from storage.buckets where id = 'barber-photos';           -- expect 1 row, true
```

Then, with the app pointed at the online project:
- sign in as a test client;
- book a time with a test barber;
- send a message;
- as the barber, confirm the booking.

### 6. The settings the updates can't change

These are already written up elsewhere. Do them the same day:

1. The sign-in settings in [security-review.md](security-review.md), under "Settings only you can
   change": confirm email, password length 10, the reset email template and 15-minute codes.
2. Reminders, from [reminders.md](reminders.md), under "Turning it on online". Phone
   notifications need the Apple and Google accounts; without those, the reminder schedule can
   wait.

## If something goes wrong

- **The app shows errors after the push:** check that it's the current app from `master`. Older
  builds call some functions that changed. Update the database first, then the app, never the
  other way round.
- **The data looks wrong:** stop and bring me the details before changing anything. There's no
  automatic undo for database updates. The usual fix is a new small update that corrects things,
  and the rehearsal can test it first.
- **It has to go back to how it was:** the backups from step 2 hold the schema and data from
  before the update. A full restore replaces everything in the database, so we'd do it together.
  With no real users yet, little would be lost.

## Afterwards

- Tick "apply the updates online" in the roadmap and add a journey log row.
- Delete the backups once the app has run fine for a week. They contain everyone's accounts and
  messages.
