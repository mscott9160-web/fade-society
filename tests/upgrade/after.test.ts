// Step 2 of the upgrade rehearsal: runs after updates 21 onwards were applied on top of the data
// from before.test.ts, and checks nothing was lost and the current app works with it.
import { describe, expect, test } from "vitest";
import { createSupabaseBookingRepository } from "../../src/data/supabase-booking-repository";
import { createSupabaseMessageRepository } from "../../src/data/supabase-message-repository";
import { createSupabaseReviewRepository } from "../../src/data/supabase-review-repository";
import { admin, countRows, loadState, must, signIn } from "./shared";

const state = loadState();
const signInAs = (key: string) => signIn(state.people[key].email, state.people[key].password);

describe("after the update", () => {
  test("every row from before is still there", async () => {
    expect(await countRows()).toEqual(state.counts);
  });

  test("everyone can still sign in with their old password", async () => {
    for (const key of Object.keys(state.people)) await signInAs(key);
  });

  test("every barber got a valid, unique booking link name", async () => {
    const ids = ["jordan", "jordanTwin", "jose", "emoji", "short"].map(
      (key) => state.people[key].id,
    );
    const rows = must(await admin.from("barbers").select("id, handle").in("id", ids)) as {
      id: string;
      handle: string;
    }[];
    const handle = (key: string) => rows.find((row) => row.id === state.people[key].id)?.handle;
    // Jordan joined before their namesake, so keeps the plain name.
    expect(handle("jordan")).toBe("jordan-fade");
    expect(handle("jordanTwin")).toBe("jordan-fade-2");
    expect(handle("jose")).toBe("jos-o-neil-smith");
    // Names with fewer than 3 usable letters fall back to "barber".
    expect(handle("emoji")).toBe("barber");
    expect(handle("short")).toBe("barber-2");
  });

  test("clients see their bookings unchanged in the current app", async () => {
    const bookings = createSupabaseBookingRepository((await signInAs("sam")) as never);
    const mine = await bookings.listMine(state.people.sam.id);
    for (const key of ["upcomingConfirmed", "pastCompleted", "pastUnmarked", "declined"]) {
      const before = state.bookings[key];
      const after = mine.find((booking) => booking.id === before.id);
      expect(after, key).toBeDefined();
      expect(after?.status, key).toBe(before.status);
      expect(after?.confirmationCode, key).toBe(before.confirmationCode);
      expect(new Date(after!.startsAt).getTime(), key).toBe(new Date(before.startsAt).getTime());
    }
  });

  test("the barber sees their bookings and can mark an old visit done", async () => {
    const bookings = createSupabaseBookingRepository((await signInAs("jordan")) as never);
    const theirs = await bookings.listForProvider(state.people.jordan.id);
    for (const key of ["upcomingConfirmed", "upcomingPending", "pastCompleted", "cancelled"])
      expect(
        theirs.some((booking) => booking.id === state.bookings[key].id),
        key,
      ).toBe(true);
    const done = await bookings.updateStatus(
      state.people.jordan.id,
      state.bookings.pastUnmarked.id,
      "completed",
    );
    expect(done.status).toBe("completed");
  });

  test("a client can review an old completed visit", async () => {
    const reviews = createSupabaseReviewRepository((await signInAs("sam")) as never);
    await reviews.submitReview(state.bookings.pastCompleted.id, 5, "Great cut.");
    const barber = must(
      await admin
        .from("barbers")
        .select("rating_average, rating_count")
        .eq("id", state.people.jordan.id)
        .single(),
    );
    expect(barber).toEqual({ rating_average: 5, rating_count: 1 });
  });

  test("old messages are readable by the people in the conversation only", async () => {
    for (const key of ["sam", "jordan"]) {
      const messages = createSupabaseMessageRepository((await signInAs(key)) as never);
      const thread = await messages.listConversation(state.people[key].id, state.conversationId);
      for (const body of state.messageBodies)
        expect(
          thread.some((message) => message.body === body),
          `${key}: ${body}`,
        ).toBe(true);
    }
    // Before update 21, anyone could read every message. Pat is in no conversation.
    const outsider = await signInAs("pat");
    const read = await outsider.from("messages").select("id");
    expect(read.data ?? []).toEqual([]);
  });

  test("a client can book an open time that existed before the update", async () => {
    const bookings = createSupabaseBookingRepository((await signInAs("riley")) as never);
    const slot = must(
      await admin
        .from("availability_slots")
        .select("starts_at")
        .eq("barber_id", state.people.jordan.id)
        .eq("available", true)
        .gt("starts_at", new Date(Date.now() + 5.5 * 24 * 60 * 60 * 1000).toISOString())
        .order("starts_at")
        .limit(1)
        .single(),
    );
    const booked = await bookings.create(
      state.people.riley.id,
      { serviceId: state.serviceId, barberId: state.people.jordan.id, startsAt: slot.starts_at },
      `rehearsal-${Date.now()}`,
    );
    expect(booked.status).toBe("pending");
  });
});
