import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  admin,
  createStudio,
  join,
  must,
  nextTime,
  openSlot,
  randomUUID,
  signedOut,
  signUp,
  slotState,
  type Person,
} from "./helpers";

let studio: { id: string; serviceId: string };
let alex: Person;
let sam: Person;
let barber: Person;
let coworker: Person;
let outsideBarber: Person;
let owner: Person;

beforeAll(async () => {
  studio = await createStudio("Test Studio");
  const otherStudio = await createStudio("Other Studio");
  alex = await signUp("Alex");
  sam = await signUp("Sam");
  barber = await signUp("Barber", "barber");
  coworker = await signUp("Coworker", "barber");
  outsideBarber = await signUp("Outside Barber", "barber");
  owner = await signUp("Owner", "owner");
  await join(barber, studio.id, "barber");
  await join(coworker, studio.id, "barber");
  await join(outsideBarber, otherStudio.id, "barber");
  await join(owner, studio.id, "owner");
});

async function book(customer: Person, startsAt: string, key: string = randomUUID()) {
  return customer.bookings.create(
    customer.id,
    { serviceId: studio.serviceId, barberId: barber.id, startsAt },
    key,
  );
}

async function newBooking(customer = alex) {
  const slot = await openSlot(barber.id);
  return { slot, booking: await book(customer, slot.start) };
}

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

describe("privacy", () => {
  it("shows clients only their own bookings", async () => {
    const { booking } = await newBooking(alex);
    expect((await alex.bookings.listMine(alex.id)).map((item) => item.id)).toContain(booking.id);
    expect((await sam.bookings.listMine(sam.id)).map((item) => item.id)).not.toContain(booking.id);
    await expect(sam.bookings.getById!(sam.id, booking.id)).rejects.toThrow();
  });

  it("keeps a conversation between the client and their barber", async () => {
    const { booking } = await newBooking(alex);
    const thread = (await alex.messages.listThreads(alex.id)).find(
      (item) => item.bookingId === booking.id,
    );
    expect(thread).toBeDefined();
    const conversationId = thread!.conversationId;
    await alex.messages.send(alex.id, conversationId, "See you soon", randomUUID());
    const received = (await barber.messages.listThreads(barber.id)).find(
      (item) => item.conversationId === conversationId,
    );
    expect(received?.body).toBe("See you soon");

    for (const stranger of [sam, outsideBarber, coworker]) {
      const rows = must(
        await stranger.client.from("messages").select("id").eq("conversation_id", conversationId),
      );
      expect(rows).toEqual([]);
      await expect(
        stranger.messages.send(stranger.id, conversationId, "Hello", randomUUID()),
      ).rejects.toThrow(/access denied/i);
    }
    expect(
      must(await alex.client.from("messages").select("id").eq("conversation_id", conversationId)),
    ).toHaveLength(1);
  });

  it("loads a whole conversation, oldest first, only for its two people", async () => {
    const { booking } = await newBooking(alex);
    const { conversationId } = (await alex.messages.listThreads(alex.id)).find(
      (item) => item.bookingId === booking.id,
    )!;
    await alex.messages.send(alex.id, conversationId, "Can I come early?", randomUUID());
    await barber.messages.send(barber.id, conversationId, "Sure", randomUUID());
    await alex.messages.send(alex.id, conversationId, "Thanks", randomUUID());

    const seenByAlex = await alex.messages.listConversation(alex.id, conversationId);
    expect(seenByAlex.map((item) => [item.body, item.fromMe])).toEqual([
      ["Can I come early?", true],
      ["Sure", false],
      ["Thanks", true],
    ]);
    const seenByBarber = await barber.messages.listConversation(barber.id, conversationId);
    expect(seenByBarber.map((item) => item.fromMe)).toEqual([false, true, false]);
    expect(seenByBarber.every((item) => item.participantId === alex.id)).toBe(true);

    for (const stranger of [sam, outsideBarber, coworker])
      await expect(stranger.messages.listConversation(stranger.id, conversationId)).rejects.toThrow(
        /access denied/i,
      );
  });

  it("sends a retried message once", async () => {
    const { booking } = await newBooking(alex);
    const { conversationId } = (await alex.messages.listThreads(alex.id)).find(
      (item) => item.bookingId === booking.id,
    )!;
    const key = randomUUID();
    const first = await alex.messages.send(alex.id, conversationId, "Running late", key);
    const retry = await alex.messages.send(alex.id, conversationId, "Running late", key);
    expect(retry.id).toBe(first.id);
    await expect(
      alex.messages.send(alex.id, conversationId, "Something else", key),
    ).rejects.toThrow(/reused/);
  });

  it("hides clients from other clients and from barbers they never booked", async () => {
    await newBooking(alex);
    for (const stranger of [sam, outsideBarber])
      expect(must(await stranger.client.from("users").select("id").eq("id", alex.id))).toEqual([]);
    expect(must(await barber.client.from("users").select("id").eq("id", alex.id))).toHaveLength(1);
  });

  it("gives signed-out visitors no private data", async () => {
    await newBooking(alex);
    for (const table of ["users", "bookings", "messages", "conversations", "audit_events"]) {
      const { data } = await signedOut.from(table).select("*");
      expect(data ?? [], table).toEqual([]);
    }
  });

  it("does not let people change roles, bookings or times directly", async () => {
    const { booking, slot } = await newBooking(alex);
    await alex.client.from("users").update({ role: "admin" }).eq("id", alex.id);
    await alex.client.from("bookings").update({ price_cents: 0 }).eq("id", booking.id);
    await alex.client.from("availability_slots").delete().eq("id", slot.id);
    await alex.client
      .from("studio_memberships")
      .insert({ studio_id: studio.id, user_id: alex.id, membership_role: "owner" });
    const user = must(await admin.from("users").select("role").eq("id", alex.id).single());
    const row = must(
      await admin.from("bookings").select("price_cents").eq("id", booking.id).single(),
    );
    const memberships = must(
      await admin.from("studio_memberships").select("user_id").eq("user_id", alex.id),
    );
    expect(user.role).toBe("customer");
    expect(row.price_cents).toBe(4500);
    expect(memberships).toEqual([]);
    expect(await slotState(slot.id)).toBe("closed");
  });
});

describe("booking", () => {
  it("gives one time to only one client, even when they book together", async () => {
    const slot = await openSlot(barber.id);
    const results = await Promise.allSettled([
      book(alex, slot.start),
      book(sam, slot.start),
      book(alex, slot.start),
      book(sam, slot.start),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rows = must(
      await admin.from("bookings").select("id").eq("availability_slot_id", slot.id),
    );
    expect(rows).toHaveLength(1);
  });

  it("returns the same booking when a request is retried", async () => {
    const slot = await openSlot(barber.id);
    const key = randomUUID();
    const results = await Promise.all([book(alex, slot.start, key), book(alex, slot.start, key)]);
    expect(results[0].id).toBe(results[1].id);
  });

  it("rejects times in the past", async () => {
    const start = new Date(Date.now() - 3600000);
    must(
      await admin
        .from("availability_slots")
        .insert({
          barber_id: barber.id,
          starts_at: start.toISOString(),
          ends_at: new Date(start.getTime() + 3000000).toISOString(),
        })
        .select("id")
        .single(),
    );
    await expect(book(alex, start.toISOString())).rejects.toThrow(/future/);
  });

  it("lets a client cancel and someone else take the time", async () => {
    const { booking, slot } = await newBooking(alex);
    await expect(sam.bookings.cancel(sam.id, booking.id)).rejects.toThrow(/not authorized/);
    expect((await alex.bookings.cancel(alex.id, booking.id)).status).toBe("cancelled");
    expect((await book(sam, slot.start)).status).toBe("pending");
  });

  it("moves a booking and frees the old time", async () => {
    const { booking, slot } = await newBooking(alex);
    const next = await openSlot(barber.id);
    await alex.bookings.reschedule(alex.id, booking.id, next.start);
    expect(await slotState(slot.id)).toBe("open");
    expect(await slotState(next.id)).toBe("closed");
  });
});

describe("reviewing requests", () => {
  it("lets the barber confirm and complete a booking", async () => {
    const { booking } = await newBooking();
    const confirmed = await barber.bookings.updateStatus(barber.id, booking.id, "confirmed");
    expect(confirmed.status).toBe("confirmed");
    // Not before the visit has started.
    await expect(barber.bookings.updateStatus(barber.id, booking.id, "completed")).rejects.toThrow(
      "once its time has started",
    );
    const past = new Date(Date.now() - 3600000);
    must(
      await admin
        .from("bookings")
        .update({
          starts_at: past.toISOString(),
          ends_at: new Date(past.getTime() + 2700000).toISOString(),
        })
        .eq("id", booking.id)
        .select("id"),
    );
    const completed = await barber.bookings.updateStatus(barber.id, booking.id, "completed");
    expect(completed.status).toBe("completed");
  });

  it("lets the shop owner confirm a booking", async () => {
    const { booking } = await newBooking();
    const confirmed = await owner.bookings.updateStatus(owner.id, booking.id, "confirmed");
    expect(confirmed.status).toBe("confirmed");
  });

  it("keeps a declined time open when the barber chooses that", async () => {
    const { booking, slot } = await newBooking();
    await barber.bookings.updateStatus(barber.id, booking.id, "declined", true);
    expect(await slotState(slot.id)).toBe("open");
    expect((await book(sam, slot.start)).status).toBe("pending");
  });

  it("closes a declined time otherwise, and lets the barber reopen it", async () => {
    const { booking, slot } = await newBooking();
    await barber.bookings.updateStatus(barber.id, booking.id, "declined", false);
    expect(await slotState(slot.id)).toBe("closed");
    await expect(book(sam, slot.start)).rejects.toThrow(/unavailable/);
    const [listed] = await barber.slots.listProviderSlots(
      barber.id,
      barber.id,
      slot.start,
      slot.end,
    );
    expect(listed).toMatchObject({ id: slot.id, available: false, booked: false });
    await expect(coworker.slots.reopenProviderSlot(coworker.id, slot.id)).rejects.toThrow(
      /not authorized/,
    );
    await barber.slots.reopenProviderSlot(barber.id, slot.id);
    expect((await book(sam, slot.start)).status).toBe("pending");
    await expect(barber.slots.reopenProviderSlot(barber.id, slot.id)).rejects.toThrow(/Booked/);
  });

  it("lets the barber remove a declined time and add it again", async () => {
    const { booking, slot } = await newBooking();
    await barber.bookings.updateStatus(barber.id, booking.id, "declined", false);
    await barber.slots.removeProviderSlot(barber.id, slot.id);
    await barber.slots.addProviderSlot(barber.id, barber.id, slot.start, slot.end);
    expect((await alex.bookings.getById!(alex.id, booking.id)).status).toBe("declined");
  });

  it("stops everyone else from reviewing it", async () => {
    const { booking } = await newBooking();
    for (const person of [alex, sam, coworker, outsideBarber])
      await expect(
        person.bookings.updateStatus(person.id, booking.id, "confirmed"),
      ).rejects.toThrow(/not authorized/);
  });
});

describe("barber times", () => {
  it("lets a barber add, see and remove their own times", async () => {
    const { start, end } = nextTime();
    const added = await barber.slots.addProviderSlot(barber.id, barber.id, start, end);
    expect(new Date(added.startsAt).toISOString()).toBe(start);
    expect(new Date(added.endsAt).toISOString()).toBe(end);
    const listed = await barber.slots.listProviderSlots(barber.id, barber.id, start, end);
    expect(listed.map((slot) => [slot.id, slot.barberId])).toEqual([[added.id, barber.id]]);
    await barber.slots.removeProviderSlot(barber.id, added.id);
    expect(await slotState(added.id)).toBe("removed");
  });

  it("rejects overlapping times and other barbers' schedules", async () => {
    const { start, end } = nextTime();
    await barber.slots.addProviderSlot(barber.id, barber.id, start, end);
    await expect(barber.slots.addProviderSlot(barber.id, barber.id, start, end)).rejects.toThrow(
      /overlap|already exists/,
    );
    const free = nextTime();
    for (const person of [alex, coworker, outsideBarber])
      await expect(
        person.slots.addProviderSlot(person.id, barber.id, free.start, free.end),
      ).rejects.toThrow(/not authorized/);
  });

  it("will not remove a booked time", async () => {
    const { slot } = await newBooking();
    await expect(barber.slots.removeProviderSlot(barber.id, slot.id)).rejects.toThrow(/Booked/);
  });

  it("lets a barber close a time after the client cancels", async () => {
    const { booking, slot } = await newBooking();
    await alex.bookings.cancel(alex.id, booking.id);
    await barber.slots.removeProviderSlot(barber.id, slot.id);
    expect(await slotState(slot.id)).toBe("removed");
    expect((await alex.bookings.getById!(alex.id, booking.id)).status).toBe("cancelled");
  });

  it("stops a manager marked inactive from changing schedules", async () => {
    const manager = await signUp("Manager", "owner");
    await join(manager, studio.id, "owner");
    const first = nextTime();
    const added = await manager.slots.addProviderSlot(
      manager.id,
      barber.id,
      first.start,
      first.end,
    );
    must(
      await admin
        .from("studio_memberships")
        .update({ active: false })
        .eq("user_id", manager.id)
        .select("user_id")
        .single(),
    );
    const next = nextTime();
    await expect(
      manager.slots.addProviderSlot(manager.id, barber.id, next.start, next.end),
    ).rejects.toThrow(/not authorized/);
    await expect(manager.slots.removeProviderSlot(manager.id, added.id)).rejects.toThrow(
      /not authorized/,
    );
    await expect(
      manager.slots.listProviderSlots(manager.id, barber.id, first.start, next.end),
    ).rejects.toThrow(/not authorized/);
  });
});
