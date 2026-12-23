import { describe, expect, it } from "vitest";
import { admin, createStudio, join, must, randomUUID, signUp } from "./helpers";

// A small version of tests/load: people booking nearby times at the same moment must still
// leave the barber's gap between appointments (fixed by update 0033).
describe("booking nearby times at the same moment", () => {
  it("keeps the barber's gap between appointments", async () => {
    const BUFFER = 10;
    const studio = await createStudio(`Race Studio ${randomUUID().slice(0, 8)}`);
    must(
      await admin
        .from("studios")
        .update({ timezone: "America/Chicago" })
        .eq("id", studio.id)
        .select("id"),
    );
    const barber = await signUp("Race Barber", "barber");
    await join(barber, studio.id, "barber");
    const hours = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      starts_at: "09:00",
      ends_at: "17:00",
    }));
    const set = await barber.client.rpc("set_weekly_hours", {
      p_barber_id: barber.id,
      p_hours: hours,
      p_buffer_minutes: BUFFER,
    });
    expect(set.error).toBeNull();

    const clients = await Promise.all(Array.from({ length: 16 }, (_, n) => signUp(`Racer ${n}`)));
    const open = await clients[0].client.rpc("list_open_times", {
      p_barber_id: barber.id,
      p_service_id: studio.serviceId,
    });
    const times = (open.data as { starts_at: string }[]).map((row) => row.starts_at);
    const day = times[Math.floor(times.length / 2)].slice(0, 10);
    const sameDay = times.filter((time) => time.startsWith(day));

    await Promise.all(
      clients.map((client, n) =>
        client.client.rpc("create_booking", {
          p_service_id: studio.serviceId,
          p_barber_id: barber.id,
          p_starts_at: sameDay[n % sameDay.length],
          p_idempotency_key: randomUUID(),
        }),
      ),
    );

    const rows = must(
      await admin
        .from("bookings")
        .select("starts_at, ends_at")
        .eq("barber_id", barber.id)
        .in("status", ["pending", "confirmed"])
        .order("starts_at"),
    ) as { starts_at: string; ends_at: string }[];
    expect(rows.length).toBeGreaterThan(1);
    for (let n = 1; n < rows.length; n++) {
      const gap =
        (new Date(rows[n].starts_at).getTime() - new Date(rows[n - 1].ends_at).getTime()) / 60000;
      expect(gap).toBeGreaterThanOrEqual(BUFFER);
    }
  });
});
