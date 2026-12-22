import { describe, expect, it } from "vitest";
import {
  admin,
  createStudio,
  join,
  must,
  randomUUID,
  signUp,
  signedOut,
  type Person,
} from "./helpers";

const HOUR = 3600000;
const token = () => `ExponentPushToken[${randomUUID().replace(/-/g, "").slice(0, 22)}]`;

// Each test claims reminders "as of" its own far-future moment, so tests never take
// each other's reminders and nothing else in the database is due then.
let slot = 0;
function testNow() {
  const now = new Date();
  now.setUTCDate(now.getUTCDate() + 2000 + 20 * slot++);
  now.setUTCHours(0, 0, 0, 0);
  return now;
}

async function rpc<T>(who: Person, name: string, args?: Record<string, unknown>) {
  const { data, error } = await who.client.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}

type Claimed = {
  booking_id: string;
  kind: string;
  email: string | null;
  push_tokens: string[];
  service_name: string;
  barber_name: string;
  studio_name: string;
  starts_local: string;
};

async function claim(now: Date) {
  return must(await admin.rpc("claim_due_reminders", { p_now: now.toISOString() })) as Claimed[];
}

async function setup(timezone = "UTC") {
  const studio = await createStudio(`Reminder Studio ${randomUUID().slice(0, 8)}`);
  if (timezone !== "UTC")
    must(await admin.from("studios").update({ timezone }).eq("id", studio.id).select("id"));
  const barber = await signUp("Reminder Barber", "barber");
  await join(barber, studio.id, "barber");
  const client = await signUp("Reminder Client");
  return { studio, barber, client };
}

async function appointment(
  { studio, barber, client }: Awaited<ReturnType<typeof setup>>,
  startsAt: Date,
  status = "confirmed",
) {
  const ends = new Date(startsAt.getTime() + 45 * 60000).toISOString();
  // Upcoming appointments hold a time slot, as real bookings do.
  const slot = must(
    await admin
      .from("availability_slots")
      .insert({ barber_id: barber.id, starts_at: startsAt.toISOString(), ends_at: ends })
      .select("id")
      .single(),
  ).id as string;
  return must(
    await admin
      .from("bookings")
      .insert({
        customer_id: client.id,
        barber_id: barber.id,
        studio_id: studio.id,
        service_id: studio.serviceId,
        availability_slot_id: slot,
        starts_at: startsAt.toISOString(),
        ends_at: ends,
        price_cents: 4500,
        status,
      })
      .select("id")
      .single(),
  ).id as string;
}

describe("appointment reminders", () => {
  it("links a phone to the signed-in account and checks the address", async () => {
    const person = await signUp("Phone Owner");
    const address = token();

    await rpc(person, "register_push_token", { p_token: address, p_platform: "ios" });
    const saved = must(
      await admin.from("push_tokens").select("user_id, platform").eq("token", address),
    );
    expect(saved).toEqual([{ user_id: person.id, platform: "ios" }]);

    await expect(
      rpc(person, "register_push_token", { p_token: "not-a-token", p_platform: "ios" }),
    ).rejects.toThrow("not valid");
    await expect(
      rpc(person, "register_push_token", { p_token: token(), p_platform: "web" }),
    ).rejects.toThrow("iPhone and Android");
    const { error } = await signedOut.rpc("register_push_token", {
      p_token: token(),
      p_platform: "ios",
    });
    expect(error).not.toBeNull();
  });

  it("moves a phone to whoever signs in on it, and only its owner can unlink it", async () => {
    const first = await signUp("First Owner");
    const second = await signUp("Second Owner");
    const address = token();

    await rpc(first, "register_push_token", { p_token: address, p_platform: "android" });
    await rpc(second, "register_push_token", { p_token: address, p_platform: "android" });
    await rpc(first, "unregister_push_token", { p_token: address });
    expect(must(await admin.from("push_tokens").select("user_id").eq("token", address))).toEqual([
      { user_id: second.id },
    ]);

    await rpc(second, "unregister_push_token", { p_token: address });
    expect(must(await admin.from("push_tokens").select("token").eq("token", address))).toEqual([]);
  });

  it("keeps phone addresses and sent reminders out of reach of the app", async () => {
    const person = await signUp("Curious Client");
    await rpc(person, "register_push_token", { p_token: token(), p_platform: "ios" });

    expect(must(await person.client.from("push_tokens").select("token"))).toEqual([]);
    expect(must(await person.client.from("booking_reminders").select("booking_id"))).toEqual([]);
    const claimed = await person.client.rpc("claim_due_reminders", {});
    expect(claimed.error).not.toBeNull();
    const forgotten = await person.client.rpc("forget_push_tokens", { p_tokens: [] });
    expect(forgotten.error).not.toBeNull();
  });

  it("lets a person turn reminders off and on", async () => {
    const person = await signUp("Reminder Chooser");
    expect(await rpc(person, "get_reminders_enabled")).toBe(true);
    expect(await rpc(person, "set_reminders_enabled", { p_enabled: false })).toBe(false);
    expect(await rpc(person, "get_reminders_enabled")).toBe(false);
    expect(await rpc(person, "set_reminders_enabled", { p_enabled: true })).toBe(true);
  });

  it("hands out each reminder once, 24 hours and then 2 hours before, in the shop's time", async () => {
    const people = await setup("America/Chicago");
    const address = token();
    await rpc(people.client, "register_push_token", { p_token: address, p_platform: "ios" });
    const now = testNow();
    const startsAt = new Date(now.getTime() + 20 * HOUR + 15 * 60000);
    const booking = await appointment(people, startsAt);

    const dayBefore = (await claim(now)).filter((row) => row.booking_id === booking);
    expect(dayBefore).toHaveLength(1);
    expect(dayBefore[0]).toMatchObject({
      kind: "day_before",
      push_tokens: [address],
      service_name: "Fade",
      barber_name: "Reminder Barber",
    });
    expect(dayBefore[0].email).toMatch(/@example\.com$/);
    expect(dayBefore[0].starts_local).toBe(chicagoTime(startsAt));

    // A second run at the same time finds nothing new.
    expect((await claim(now)).filter((row) => row.booking_id === booking)).toEqual([]);

    const later = new Date(startsAt.getTime() - 90 * 60000);
    const twoHours = (await claim(later)).filter((row) => row.booking_id === booking);
    expect(twoHours.map((row) => row.kind)).toEqual(["two_hours"]);
  });

  it("skips the day-before reminder for an appointment less than 3 hours away", async () => {
    const people = await setup();
    const now = testNow();
    const booking = await appointment(people, new Date(now.getTime() + 2.5 * HOUR));

    expect((await claim(now)).filter((row) => row.booking_id === booking)).toEqual([]);
    const soon = new Date(now.getTime() + HOUR);
    expect(
      (await claim(soon)).filter((row) => row.booking_id === booking).map((row) => row.kind),
    ).toEqual(["two_hours"]);
  });

  it("only reminds about confirmed appointments for people who want reminders", async () => {
    const people = await setup();
    const now = testNow();
    const pending = await appointment(people, new Date(now.getTime() + 10 * HOUR), "pending");
    const cancelled = await appointment(people, new Date(now.getTime() + 11 * HOUR), "cancelled");
    const past = await appointment(people, new Date(now.getTime() - HOUR), "confirmed");
    const optedOut = await setup();
    await rpc(optedOut.client, "set_reminders_enabled", { p_enabled: false });
    const quiet = await appointment(optedOut, new Date(now.getTime() + 12 * HOUR));
    const noPhone = await appointment(people, new Date(now.getTime() + 13 * HOUR));

    const ids = (await claim(now)).map((row) => row.booking_id);
    expect(ids).not.toContain(pending);
    expect(ids).not.toContain(cancelled);
    expect(ids).not.toContain(past);
    expect(ids).not.toContain(quiet);
    // No phone linked: still handed out, so the sender can email instead.
    expect(ids).toContain(noPhone);
  });

  it("forgets phone addresses that stopped working", async () => {
    const person = await signUp("Old Phone");
    const address = token();
    await rpc(person, "register_push_token", { p_token: address, p_platform: "android" });

    expect(must(await admin.rpc("forget_push_tokens", { p_tokens: [address] }))).toBe(1);
    expect(must(await admin.from("push_tokens").select("token").eq("token", address))).toEqual([]);
  });
});

/** The same wording the database uses, e.g. "Wednesday, Dec 23 at 9:15 AM". */
function chicagoTime(date: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      weekday: "long",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.weekday}, ${parts.month} ${parts.day} at ${parts.hour}:${parts.minute} ${parts.dayPeriod}`;
}
