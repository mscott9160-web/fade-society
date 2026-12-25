// Step 1 of the upgrade rehearsal: runs against a database with only updates 1–20, like the
// online one, and fills it with the kinds of data real use would leave behind.
import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { admin, countRows, must, saveState, type RehearsalState } from "./shared";

const day = 24 * 60 * 60 * 1000;
// 16:00 UTC is 10:00 in Austin, inside the barbers' hours.
const at = (daysFromNow: number, hourUtc = 16) => {
  const date = new Date(Date.now() + daysFromNow * day);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date.toISOString();
};

async function person(key: string, name: string, state: RehearsalState) {
  const email = `rehearsal-${key}-${randomUUID().slice(0, 8)}@example.com`;
  const password = randomUUID();
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  if (created.error || !created.data.user) throw created.error ?? new Error("No user");
  const id = created.data.user.id;
  state.people[key] = { id, email, password, name };
  return id;
}

async function makeBarber(key: string, name: string, state: RehearsalState) {
  const id = await person(key, name, state);
  must(await admin.from("users").update({ role: "barber" }).eq("id", id).select("id").single());
  must(
    await admin
      .from("barbers")
      .insert({ id, studio_id: state.studioId, specialty: "Fades" })
      .select("id")
      .single(),
  );
  must(
    await admin
      .from("studio_memberships")
      .insert({ studio_id: state.studioId, user_id: id, membership_role: "barber" })
      .select("user_id")
      .single(),
  );
  return id;
}

async function slot(barberId: string, startsAt: string, available: boolean) {
  const endsAt = new Date(new Date(startsAt).getTime() + 45 * 60 * 1000).toISOString();
  return must(
    await admin
      .from("availability_slots")
      .insert({ barber_id: barberId, starts_at: startsAt, ends_at: endsAt, available })
      .select("id, starts_at, ends_at")
      .single(),
  );
}

async function booking(
  key: string,
  state: RehearsalState,
  customerId: string,
  barberId: string,
  startsAt: string,
  status: string,
) {
  // Taken times are closed; a cancelled or declined booking's time was given back.
  const time = await slot(barberId, startsAt, ["cancelled", "declined"].includes(status));
  const row = must(
    await admin
      .from("bookings")
      .insert({
        customer_id: customerId,
        barber_id: barberId,
        studio_id: state.studioId,
        service_id: state.serviceId,
        availability_slot_id: time.id,
        starts_at: time.starts_at,
        ends_at: time.ends_at,
        price_cents: 4500,
        status,
      })
      .select("id, status, starts_at, confirmation_code")
      .single(),
  );
  state.bookings[key] = {
    id: row.id,
    status: row.status,
    startsAt: row.starts_at,
    confirmationCode: row.confirmation_code,
  };
  return row.id as string;
}

test("fills the update-20 database with realistic data", async () => {
  // scripts/rehearse-upgrade.mjs has already checked that only updates 1–20 are applied.
  const state: RehearsalState = {
    people: {},
    studioId: "",
    serviceId: "",
    bookings: {},
    conversationId: "",
    messageBodies: [],
    counts: {},
  };
  const studio = must(
    await admin
      .from("studios")
      .insert({ name: "Rehearsal Studio", address: "1 Test Street, Austin, TX" })
      .select("id")
      .single(),
  );
  state.studioId = studio.id;
  const service = must(
    await admin
      .from("services")
      .insert({ studio_id: studio.id, name: "Fade", duration_minutes: 45, price_cents: 4500 })
      .select("id")
      .single(),
  );
  state.serviceId = service.id;

  // Names chosen to test update 27, which makes each barber's link name from their name.
  const jordan = await makeBarber("jordan", "Jordan Fade", state);
  await makeBarber("jordanTwin", "Jordan Fade", state);
  const jose = await makeBarber("jose", "José O'Neil-Smith", state);
  await makeBarber("emoji", "✂️✂️", state);
  await makeBarber("short", "Al", state);

  const sam = await person("sam", "Sam Client", state);
  const riley = await person("riley", "Riley Client", state);
  await person("pat", "Pat Outsider", state);

  for (let weekday = 0; weekday < 7; weekday++)
    must(
      await admin
        .from("availability_rules")
        .insert({
          barber_id: jordan,
          day_of_week: weekday,
          starts_at: "09:00",
          ends_at: "18:00",
          provider_timezone: "America/Chicago",
        })
        .select("id")
        .single(),
    );

  await booking("upcomingConfirmed", state, sam, jordan, at(3), "confirmed");
  await booking("upcomingPending", state, riley, jordan, at(4), "pending");
  await booking("pastCompleted", state, sam, jordan, at(-5), "completed");
  // Real data has visits nobody marked done; the barber should still be able to after the update.
  await booking("pastUnmarked", state, sam, jordan, at(-2), "confirmed");
  await booking("cancelled", state, riley, jordan, at(5), "cancelled");
  await booking("declined", state, sam, jose, at(3), "declined");
  await slot(jordan, at(6), true);
  await slot(jordan, at(6, 17), true);

  // Booking a time makes a conversation for it (update 9).
  const conversation = must(
    await admin
      .from("conversations")
      .select("id")
      .eq("booking_id", state.bookings.upcomingConfirmed.id)
      .single(),
  );
  state.conversationId = conversation.id;
  state.messageBodies = ["See you Thursday!", "Confirmed, see you then."];
  for (const [sender, body] of [
    [sam, state.messageBodies[0]],
    [jordan, state.messageBodies[1]],
  ])
    must(
      await admin
        .from("messages")
        .insert({ conversation_id: conversation.id, sender_id: sender, body })
        .select("id")
        .single(),
    );
  must(
    await admin
      .from("conversation_read_state")
      .upsert({
        conversation_id: conversation.id,
        user_id: sam,
        last_read_at: new Date().toISOString(),
      })
      .select("user_id")
      .single(),
  );

  state.counts = await countRows();
  for (const table of ["bookings", "messages", "conversations", "barbers"])
    expect(state.counts[table], table).toBeGreaterThan(0);
  saveState(state);
});
