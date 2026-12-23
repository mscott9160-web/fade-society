import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  createStudio,
  join,
  must,
  openSlot,
  randomUUID,
  signUp,
  type Person,
} from "./helpers";

const ZONE = "America/Chicago";
const SERVICE_MINUTES = 45; // createStudio's service

let studio: { id: string; serviceId: string };
let barber: Person;
let alex: Person;
let sam: Person;
let outsider: Person;

const everyDay = (opens = "09:00", closes = "17:00") =>
  [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, starts_at: opens, ends_at: closes }));

const local = (iso: string) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((part) => [part.type, part.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
};

/** The shop's local date `offset` days from today. */
const dayFromToday = (offset: number) =>
  local(new Date(Date.now() + offset * 86400000).toISOString()).day;

async function setHours(hours = everyDay(), buffer = 0, by: Person = barber) {
  const { error } = await by.client.rpc("set_weekly_hours", {
    p_barber_id: barber.id,
    p_hours: hours,
    p_buffer_minutes: buffer,
  });
  if (error) throw new Error(error.message);
}

async function openTimes(who: Person = alex, ignoreBookingId?: string) {
  const { data, error } = await who.client.rpc("list_open_times", {
    p_barber_id: barber.id,
    p_service_id: studio.serviceId,
    ...(ignoreBookingId ? { p_ignore_booking_id: ignoreBookingId } : {}),
  });
  if (error) throw new Error(error.message);
  return (data as { starts_at: string }[]).map((row) => new Date(row.starts_at).toISOString());
}

async function timesOn(day: string, who: Person = alex, ignoreBookingId?: string) {
  return (await openTimes(who, ignoreBookingId))
    .filter((iso) => local(iso).day === day)
    .map((iso) => ({ iso, time: local(iso).time }));
}

const book = (who: Person, startsAt: string) =>
  who.bookings.create(
    who.id,
    { serviceId: studio.serviceId, barberId: barber.id, startsAt },
    randomUUID(),
  );

// Each client may have only 2 requests waiting per barber (update 0034). These tests reuse the
// same clients, so earlier requests are closed between tests.
afterEach(async () => {
  must(
    await admin
      .from("bookings")
      .update({ status: "cancelled" })
      .eq("barber_id", barber.id)
      .eq("status", "pending")
      .select("id"),
  );
});

beforeAll(async () => {
  studio = await createStudio("Hours Studio");
  must(
    await admin
      .from("studios")
      .update({ timezone: ZONE })
      .eq("id", studio.id)
      .select("id")
      .single(),
  );
  barber = await signUp("Hours Barber", "barber");
  alex = await signUp("Hours Alex");
  sam = await signUp("Hours Sam");
  outsider = await signUp("Hours Outsider", "barber");
  await join(barber, studio.id, "barber");
  const otherStudio = await createStudio("Other Hours Studio");
  await join(outsider, otherStudio.id, "barber");
});

describe("weekly hours", () => {
  it("offers start times every 15 minutes inside the hours, where the service fits", async () => {
    await setHours();
    const times = await openTimes();
    expect(times.length).toBeGreaterThan(0);
    for (const iso of times) {
      const { time } = local(iso);
      const [h, m] = time.split(":").map(Number);
      const minutes = h * 60 + m;
      expect(m % 15, time).toBe(0);
      expect(minutes, time).toBeGreaterThanOrEqual(9 * 60);
      expect(minutes + SERVICE_MINUTES, time).toBeLessThanOrEqual(17 * 60);
      expect(new Date(iso).getTime()).toBeGreaterThan(Date.now());
      expect(new Date(iso).getTime()).toBeLessThan(Date.now() + 14 * 86400000);
    }
    const day = await timesOn(dayFromToday(3));
    expect(day[0].time).toBe("09:00");
    expect(day.at(-1)!.time).toBe("16:15");
  });

  it("skips booked time, and keeps the gap the barber asked for", async () => {
    await setHours();
    const day = dayFromToday(4);
    const nine = (await timesOn(day))[0];
    await book(alex, nine.iso);
    expect((await timesOn(day)).slice(0, 2).map((t) => t.time)).toEqual(["09:45", "10:00"]);

    await setHours(everyDay(), 15);
    expect((await timesOn(day))[0].time).toBe("10:00");
    await setHours();
  });

  it("offers nothing on a day off, and the day comes back when removed", async () => {
    await setHours();
    const day = dayFromToday(5);
    const set = async (off: boolean) => {
      const { error } = await barber.client.rpc("set_day_off", {
        p_barber_id: barber.id,
        p_day: day,
        p_off: off,
      });
      if (error) throw new Error(error.message);
    };
    await set(true);
    expect(await timesOn(day)).toEqual([]);
    await set(false);
    expect((await timesOn(day)).length).toBeGreaterThan(0);
  });

  it("gives overlapping times to only one client, even when they book together", async () => {
    await setHours();
    const day = await timesOn(dayFromToday(6));
    const [nine, nineFifteen] = day;
    const results = await Promise.allSettled([
      book(alex, nine.iso),
      book(sam, nineFifteen.iso),
      book(sam, nine.iso),
      book(alex, nineFifteen.iso),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  });

  it("frees the time when a client cancels", async () => {
    await setHours();
    const day = dayFromToday(7);
    const nine = (await timesOn(day))[0];
    const booking = await book(alex, nine.iso);
    expect((await timesOn(day))[0].time).not.toBe("09:00");
    await alex.bookings.cancel!(alex.id, booking.id);
    expect((await timesOn(day))[0].time).toBe("09:00");
  });

  it("lets the barber keep a declined time open, or close it and reopen it later", async () => {
    await setHours();
    const day = dayFromToday(8);
    const decline = async (keepOpen: boolean) => {
      const nine = (await timesOn(day))[0];
      expect(nine.time).toBe("09:00");
      const booking = await book(alex, nine.iso);
      const { error } = await barber.client.rpc("update_booking_status", {
        p_booking_id: booking.id,
        p_status: "declined",
        p_keep_time_open: keepOpen,
      });
      if (error) throw new Error(error.message);
      return booking;
    };

    await decline(true);
    expect((await timesOn(day))[0].time).toBe("09:00");

    const closed = await decline(false);
    expect((await timesOn(day))[0].time).toBe("09:45");
    const slot = must(
      await admin.from("bookings").select("availability_slot_id").eq("id", closed.id).single(),
    );
    const { error } = await barber.client.rpc("reopen_provider_availability", {
      p_slot_id: slot.availability_slot_id,
    });
    if (error) throw new Error(error.message);
    expect((await timesOn(day))[0].time).toBe("09:00");
  });

  it("lets a client move their appointment to an overlapping time", async () => {
    await setHours();
    const day = dayFromToday(9);
    const [nine] = await timesOn(day);
    const booking = await book(alex, nine.iso);
    const choices = await timesOn(day, alex, booking.id);
    const nineFifteen = choices.find((t) => t.time === "09:15")!;
    expect(nineFifteen).toBeDefined();
    const moved = await alex.bookings.reschedule!(alex.id, booking.id, nineFifteen.iso);
    expect(local(moved.startsAt).time).toBe("09:15");
    expect((await timesOn(day)).map((t) => t.time)).not.toContain("09:00");
    expect((await timesOn(day))[0].time).toBe("10:00");
  });

  it("still offers one-off times the barber adds", async () => {
    await setHours([]);
    const slot = await openSlot(barber.id);
    expect(await openTimes()).toContain(new Date(slot.start).toISOString());
    await book(sam, slot.start);
    expect(await openTimes()).not.toContain(new Date(slot.start).toISOString());
    await setHours();
  });

  it("lets only the barber or their shop's managers change the hours", async () => {
    for (const stranger of [alex, outsider])
      await expect(setHours(everyDay(), 0, stranger)).rejects.toThrow(/not authorized/);
  });

  it("checks the hours make sense", async () => {
    await expect(setHours([{ weekday: 1, starts_at: "17:00", ends_at: "09:00" }])).rejects.toThrow(
      /end after/,
    );
    await expect(
      setHours([
        { weekday: 1, starts_at: "09:00", ends_at: "13:00" },
        { weekday: 1, starts_at: "12:00", ends_at: "17:00" },
      ]),
    ).rejects.toThrow(/overlap/);
    await expect(setHours(everyDay(), 90)).rejects.toThrow(/0 to 60/);
  });

  it("needs the shop's time zone before hours can be set", async () => {
    const plain = await createStudio("No Zone Studio");
    const noZoneBarber = await signUp("No Zone Barber", "barber");
    await join(noZoneBarber, plain.id, "barber");
    const { error } = await noZoneBarber.client.rpc("set_weekly_hours", {
      p_barber_id: noZoneBarber.id,
      p_hours: everyDay(),
      p_buffer_minutes: 0,
    });
    expect(error?.message).toMatch(/time zone/);
  });
});
