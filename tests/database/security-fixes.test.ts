import { describe, expect, it } from "vitest";
import {
  admin,
  createStudio,
  join,
  must,
  openSlot,
  randomUUID,
  signUp,
  signedOut,
  type Person,
} from "./helpers";

// Update 0034: fixes from the pre-launch security review.

async function shop() {
  const studio = await createStudio(`Guarded Studio ${randomUUID().slice(0, 8)}`);
  const barber = await signUp("Guarded Barber", "barber");
  await join(barber, studio.id, "barber");
  return { studio, barber };
}

async function request(who: Person, place: Awaited<ReturnType<typeof shop>>) {
  const slot = await openSlot(place.barber.id);
  return who.bookings.create(
    who.id,
    { serviceId: place.studio.serviceId, barberId: place.barber.id, startsAt: slot.start },
    randomUUID(),
  );
}

async function completeInPast(bookingId: string) {
  const past = new Date(Date.now() - 86400000);
  must(
    await admin
      .from("bookings")
      .update({
        status: "completed",
        starts_at: past.toISOString(),
        ends_at: new Date(past.getTime() + 2700000).toISOString(),
      })
      .eq("id", bookingId)
      .select("id"),
  );
}

async function review(who: Person, bookingId: string, rating: number) {
  const { error } = await who.client.rpc("submit_review", {
    p_booking_id: bookingId,
    p_rating: rating,
  });
  if (error) throw new Error(error.message);
}

describe("booking requests", () => {
  it("doesn't let a barber book their own shop", async () => {
    const place = await shop();
    await expect(request(place.barber, place)).rejects.toThrow("own shop");
  });

  it("doesn't let a blocked person book", async () => {
    const place = await shop();
    const client = await signUp("Blocked Client");
    must(
      await admin
        .from("user_blocks")
        .insert({ blocker_id: place.barber.id, blocked_id: client.id })
        .select("blocker_id"),
    );
    await expect(request(client, place)).rejects.toThrow("isn't taking bookings from you");
  });

  it("allows 2 waiting requests per barber", async () => {
    const place = await shop();
    const client = await signUp("Eager Client");
    await request(client, place);
    await request(client, place);
    await expect(request(client, place)).rejects.toThrow("2 requests waiting");
  });

  it("sends a moved appointment back to the barber to confirm", async () => {
    const place = await shop();
    const client = await signUp("Moving Client");
    const booking = await request(client, place);
    await place.barber.bookings.updateStatus(place.barber.id, booking.id, "confirmed");
    const later = await openSlot(place.barber.id);
    const moved = await client.bookings.reschedule(client.id, booking.id, later.start);
    expect(moved.status).toBe("pending");
  });
});

describe("reviews", () => {
  it("doesn't let someone in the barber's shop review them", async () => {
    const place = await shop();
    const client = await signUp("Future Colleague");
    const booking = await request(client, place);
    await completeInPast(booking.id);
    await join(client, place.studio.id, "barber");
    await expect(review(client, booking.id, 5)).rejects.toThrow("own shop");
  });

  it("counts each client once in a barber's rating", async () => {
    const place = await shop();
    const regular = await signUp("Regular Client");
    const other = await signUp("Other Client");
    for (const [who, rating] of [
      [regular, 5],
      [regular, 5],
      [other, 3],
    ] as const) {
      const booking = await request(who, place);
      await completeInPast(booking.id);
      await review(who, booking.id, rating);
    }
    const barber = must(
      await admin
        .from("barbers")
        .select("rating_average, rating_count")
        .eq("id", place.barber.id)
        .single(),
    );
    expect(barber.rating_count).toBe(2);
    expect(Number(barber.rating_average)).toBe(4);
  });
});

describe("accounts", () => {
  it("never shows the email address as a name", async () => {
    const created = await admin.auth.admin.createUser({
      email: `${randomUUID()}@example.com`,
      password: randomUUID(),
      email_confirm: true,
    });
    const id = created.data.user!.id;
    const user = must(await admin.from("users").select("display_name").eq("id", id).single());
    expect(user.display_name).toBe("Client");
    await admin.auth.admin.deleteUser(id);
  });

  it("gives signed-out callers no database functions", async () => {
    const { error } = await signedOut.rpc("list_barber_search_details");
    expect(error?.message).toMatch(/permission denied/);
  });
});
