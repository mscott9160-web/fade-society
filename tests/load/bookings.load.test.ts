import { beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  createStudio,
  join,
  must,
  randomUUID,
  signUp,
  type Person,
} from "../database/helpers";

/*
 * Many people booking one barber at the same moment, against a local Supabase. It checks the
 * promises booking makes under pressure: one person per time, no overlapping appointments
 * (including the barber's gap), clear refusals instead of errors, and reads that stay fast.
 */

const ZONE = "America/Chicago";
const CLIENTS = 60;
const BUFFER_MINUTES = 10;

let studio: { id: string; serviceId: string };
let barber: Person;
let clients: Person[] = [];

/** Runs fn for each item with at most `limit` in flight. */
async function inBatches<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>) {
  const results: R[] = [];
  for (let start = 0; start < items.length; start += limit)
    results.push(...(await Promise.all(items.slice(start, start + limit).map(fn))));
  return results;
}

const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};

async function openTimes(who: Person) {
  const { data, error } = await who.client.rpc("list_open_times", {
    p_barber_id: barber.id,
    p_service_id: studio.serviceId,
  });
  if (error) throw new Error(error.message);
  return (data as { starts_at: string }[]).map((row) => new Date(row.starts_at).toISOString());
}

/** Tries to book; returns "booked", or the refusal message. Throws on anything unexpected. */
async function tryBook(who: Person, startsAt: string) {
  const { error } = await who.client.rpc("create_booking", {
    p_service_id: studio.serviceId,
    p_barber_id: barber.id,
    p_starts_at: startsAt,
    p_idempotency_key: randomUUID(),
  });
  return error ? error.message : "booked";
}

async function activeBookings() {
  return must(
    await admin
      .from("bookings")
      .select("starts_at, ends_at, customer_id")
      .eq("barber_id", barber.id)
      .in("status", ["pending", "confirmed"])
      .order("starts_at"),
  ) as { starts_at: string; ends_at: string; customer_id: string }[];
}

beforeAll(async () => {
  studio = await createStudio(`Load Studio ${randomUUID().slice(0, 8)}`);
  must(await admin.from("studios").update({ timezone: ZONE }).eq("id", studio.id).select("id"));
  barber = await signUp("Busy Barber", "barber");
  await join(barber, studio.id, "barber");
  const { error } = await barber.client.rpc("set_weekly_hours", {
    p_barber_id: barber.id,
    p_hours: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      starts_at: "09:00",
      ends_at: "17:00",
    })),
    p_buffer_minutes: BUFFER_MINUTES,
  });
  if (error) throw new Error(error.message);
  clients = await inBatches(
    Array.from({ length: CLIENTS }, (_, n) => n),
    10,
    (n) => signUp(`Load Client ${n}`),
  );
});

describe("many people booking at once", () => {
  it("gives one time to exactly one person when everyone wants it", async () => {
    const [wanted] = (await openTimes(clients[0])).slice(-1);
    const outcomes = await Promise.all(clients.map((client) => tryBook(client, wanted)));

    expect(outcomes.filter((outcome) => outcome === "booked")).toHaveLength(1);
    const refusals = new Set(outcomes.filter((outcome) => outcome !== "booked"));
    console.log("Refusals when everyone wants one time:", [...refusals]);
    // Every refusal is a clear, expected message, not a crash or a timeout.
    for (const message of refusals) expect(message).toMatch(/unavailable/i);
    const sameTime = (await activeBookings()).filter(
      (row) => new Date(row.starts_at).toISOString() === wanted,
    );
    expect(sameTime).toHaveLength(1);
  });

  it("never lets appointments overlap when people pick nearby times together", async () => {
    // Everyone grabs a time on the same day, on the 15-minute grid, so most choices clash
    // with someone else's 45-minute appointment plus the barber's 10-minute gap.
    const times = await openTimes(clients[1]);
    const day = times[Math.floor(times.length / 2)].slice(0, 10);
    const sameDay = times.filter((time) => time.startsWith(day));
    const outcomes = await Promise.all(
      clients.map((client, n) => tryBook(client, sameDay[n % sameDay.length])),
    );

    const booked = outcomes.filter((outcome) => outcome === "booked").length;
    console.log(`Nearby times: ${booked} booked, ${outcomes.length - booked} refused:`, [
      ...new Set(outcomes.filter((outcome) => outcome !== "booked")),
    ]);
    expect(booked).toBeGreaterThan(0);
    for (const message of new Set(outcomes.filter((outcome) => outcome !== "booked")))
      expect(message).toMatch(/unavailable/i);

    const rows = await activeBookings();
    for (let n = 1; n < rows.length; n++) {
      const gapMinutes =
        (new Date(rows[n].starts_at).getTime() - new Date(rows[n - 1].ends_at).getTime()) / 60000;
      expect(
        gapMinutes,
        `${rows[n - 1].starts_at} and ${rows[n].starts_at}`,
      ).toBeGreaterThanOrEqual(BUFFER_MINUTES);
    }
  });

  it("books everyone when they all pick different times", async () => {
    const before = (await activeBookings()).length;
    const free = await openTimes(clients[2]);
    // Times at least an hour apart can't clash, so every one should succeed.
    const spaced: string[] = [];
    for (const time of free) {
      const last = spaced[spaced.length - 1];
      if (!last || new Date(time).getTime() - new Date(last).getTime() >= 3600000)
        spaced.push(time);
    }
    const picks = spaced.slice(0, 30);
    // People with no request waiting yet, so the 2-per-barber limit doesn't apply.
    const waiting = new Set((await activeBookings()).map((row) => row.customer_id));
    const fresh = clients.filter((client) => !waiting.has(client.id));
    const outcomes = await Promise.all(picks.map((time, n) => tryBook(fresh[n], time)));

    expect(outcomes.filter((outcome) => outcome !== "booked")).toEqual([]);
    expect((await activeBookings()).length).toBe(before + picks.length);
  });

  it("keeps searching and open times quick while busy", async () => {
    const timings: number[] = [];
    const failures: string[] = [];
    await inBatches(
      Array.from({ length: 200 }, (_, n) => n),
      50,
      async (n) => {
        const who = clients[n % clients.length];
        const started = performance.now();
        const { error } =
          n % 2 === 0
            ? await who.client.rpc("list_open_times", {
                p_barber_id: barber.id,
                p_service_id: studio.serviceId,
              })
            : await who.client.rpc("list_barber_search_details");
        timings.push(performance.now() - started);
        if (error) failures.push(error.message);
      },
    );

    const p50 = Math.round(percentile(timings, 50));
    const p95 = Math.round(percentile(timings, 95));
    console.log(`200 reads, 50 at a time: median ${p50} ms, 95th percentile ${p95} ms`);
    expect(failures).toEqual([]);
    // Generous for a laptop running everything in Docker; the hosted database is faster.
    expect(p95).toBeLessThan(5000);
  });
});
