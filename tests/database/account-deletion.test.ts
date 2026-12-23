import { beforeEach, describe, expect, it } from "vitest";
import {
  admin,
  createStudio,
  join,
  must,
  openSlot,
  randomUUID,
  signUp,
  signedOut,
  slotState,
  type Person,
} from "./helpers";

let studio: { id: string; serviceId: string };
let barber: Person;

const book = (who: Person, startsAt: string) =>
  who.bookings.create(
    who.id,
    { serviceId: studio.serviceId, barberId: barber.id, startsAt },
    randomUUID(),
  );

/** A finished appointment from last week, written directly as history. */
async function pastAppointment(customer: Person) {
  const start = new Date(Date.now() - 7 * 86400000);
  return must(
    await admin
      .from("bookings")
      .insert({
        customer_id: customer.id,
        barber_id: barber.id,
        studio_id: studio.id,
        service_id: studio.serviceId,
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 45 * 60000).toISOString(),
        price_cents: 4500,
        status: "completed",
      })
      .select("id")
      .single(),
  ).id as string;
}

async function deleteAccount(who: Person) {
  const { error } = await who.client.rpc("delete_my_account");
  if (error) throw new Error(error.message);
}

async function exists(id: string) {
  const { data, error } = await admin.auth.admin.getUserById(id);
  if (error && !/not found/i.test(error.message)) throw error;
  return Boolean(data?.user);
}

beforeEach(async () => {
  studio = await createStudio(`Deletion Studio ${randomUUID().slice(0, 8)}`);
  barber = await signUp("Deletion Barber", "barber");
  await join(barber, studio.id, "barber");
});

describe("deleting an account", () => {
  it("removes a client and their messages, frees upcoming times, and keeps history anonymous", async () => {
    const client = await signUp("Leaving Client");
    const slot = await openSlot(barber.id);
    const upcoming = await book(client, slot.start);
    const { conversationId } = (await client.messages.listThreads(client.id)).find(
      (item) => item.bookingId === upcoming.id,
    )!;
    await client.messages.send(client.id, conversationId, "See you then", randomUUID());
    const past = await pastAppointment(client);

    await deleteAccount(client);

    expect(await exists(client.id)).toBe(false);
    expect(must(await admin.from("users").select("id").eq("id", client.id))).toEqual([]);
    expect(must(await admin.from("conversations").select("id").eq("id", conversationId))).toEqual(
      [],
    );
    expect(await slotState(slot.id)).toBe("open");

    const rows = must(
      await admin.from("bookings").select("id, customer_id, status").in("id", [upcoming.id, past]),
    );
    expect(rows.find((row) => row.id === upcoming.id)).toMatchObject({
      customer_id: null,
      status: "cancelled",
    });
    expect(rows.find((row) => row.id === past)).toMatchObject({
      customer_id: null,
      status: "completed",
    });

    const history = await barber.bookings.listForProvider(barber.id);
    expect(history.find((item) => item.id === past)?.customerName).toBe("Deleted client");
  });

  it("stops a barber with upcoming appointments, then lets them go once those are cancelled", async () => {
    const client = await signUp("Staying Client");
    const slot = await openSlot(barber.id);
    const upcoming = await book(client, slot.start);
    const past = await pastAppointment(client);

    await expect(deleteAccount(barber)).rejects.toThrow(/upcoming appointments/);
    expect(await exists(barber.id)).toBe(true);

    await client.bookings.cancel(client.id, upcoming.id);
    await deleteAccount(barber);

    expect(await exists(barber.id)).toBe(false);
    const mine = await client.bookings.listMine(client.id);
    expect(mine.find((item) => item.id === past)?.barberName).toBe("Former barber");
  });

  it("stops the only owner of a shop with other members", async () => {
    const owner = await signUp("Only Owner", "owner");
    await join(owner, studio.id, "owner");
    await expect(deleteAccount(owner)).rejects.toThrow(/only owner/);

    const coOwner = await signUp("Second Owner", "owner");
    await join(coOwner, studio.id, "owner");
    await deleteAccount(owner);
    expect(await exists(owner.id)).toBe(false);
  });

  it("deletes only the person asking", async () => {
    const leaving = await signUp("Leaving");
    const staying = await signUp("Staying");
    await deleteAccount(leaving);
    expect(await exists(staying.id)).toBe(true);
    const { error } = await signedOut.rpc("delete_my_account");
    expect(error).not.toBeNull();
  });
});

describe("the team removing an account", () => {
  const teamDelete = (userId: string, reason = "Abusive messages to barbers") =>
    admin.rpc("delete_account_as_team", { p_user_id: userId, p_reason: reason });

  it("removes a barber with upcoming appointments, frees the times and records why", async () => {
    const client = await signUp("Kept Client");
    const slot = await openSlot(barber.id);
    const upcoming = await book(client, slot.start);
    const { conversationId } = (await client.messages.listThreads(client.id)).find(
      (item) => item.bookingId === upcoming.id,
    )!;
    await barber.messages.send(barber.id, conversationId, "Rude message", randomUUID());

    expect((await teamDelete(barber.id)).error).toBeNull();

    expect(await exists(barber.id)).toBe(false);
    expect(await exists(client.id)).toBe(true);
    const row = must(await admin.from("bookings").select("status").eq("id", upcoming.id).single());
    expect(row.status).toBe("cancelled");
    const events = must(
      await admin
        .from("audit_events")
        .select("metadata")
        .eq("event_type", "account_deleted_by_team")
        .eq("entity_id", barber.id),
    );
    expect(events).toEqual([{ metadata: { reason: "Abusive messages to barbers" } }]);
  });

  it("needs a reason, and only the team can run it", async () => {
    const client = await signUp("Abusive Client");
    expect((await teamDelete(client.id, "")).error?.message).toMatch(/reason/);
    const { error } = await client.client.rpc("delete_account_as_team", {
      p_user_id: barber.id,
      p_reason: "Trying it myself",
    });
    expect(error?.message).toMatch(/permission denied/);
    expect(await exists(barber.id)).toBe(true);
  });
});
