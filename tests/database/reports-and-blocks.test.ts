import { describe, expect, it } from "vitest";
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

/** A client and a barber who share a conversation through a booking. */
async function pair() {
  const studio = await createStudio(`Safety Studio ${randomUUID().slice(0, 8)}`);
  const barber = await signUp("Safety Barber", "barber");
  await join(barber, studio.id, "barber");
  const client = await signUp("Safety Client");
  const slot = await openSlot(barber.id);
  const booking = await client.bookings.create(
    client.id,
    { serviceId: studio.serviceId, barberId: barber.id, startsAt: slot.start },
    randomUUID(),
  );
  const { conversationId } = (await client.messages.listThreads(client.id)).find(
    (thread) => thread.bookingId === booking.id,
  )!;
  return { client, barber, conversationId };
}

async function rpc(who: Person, name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await who.client.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

const send = (who: Person, conversationId: string, body: string) =>
  who.messages.send(who.id, conversationId, body, randomUUID());

describe("reporting", () => {
  it("records a reported message with a copy of what it said", async () => {
    const { client, barber, conversationId } = await pair();
    const message = await send(barber, conversationId, "Something rude");

    const reportId = await rpc(client, "report_message", {
      p_message_id: message.id,
      p_reason: "harassment",
      p_details: "  Third time this week  ",
    });

    const report = must(await admin.from("reports").select("*").eq("id", reportId).single());
    expect(report).toMatchObject({
      reporter_id: client.id,
      reported_user_id: barber.id,
      message_id: message.id,
      conversation_id: conversationId,
      message_body: "Something rude",
      reason: "harassment",
      details: "Third time this week",
      status: "open",
    });
    // The evidence stays even if the message is later deleted.
    must(
      await admin
        .from("message_idempotency_keys")
        .delete()
        .eq("message_id", message.id)
        .select("message_id"),
    );
    must(await admin.from("messages").delete().eq("id", message.id).select("id"));
    expect(
      must(await admin.from("reports").select("message_body").eq("id", reportId).single())
        .message_body,
    ).toBe("Something rude");
  });

  it("refuses reports that make no sense", async () => {
    const { client, barber, conversationId } = await pair();
    const mine = await send(client, conversationId, "My own words");
    const theirs = await send(barber, conversationId, "Their words");
    const stranger = await signUp("Stranger");

    await expect(
      rpc(client, "report_message", { p_message_id: mine.id, p_reason: "spam" }),
    ).rejects.toThrow("your own message");
    await expect(
      rpc(client, "report_message", { p_message_id: theirs.id, p_reason: "nonsense" }),
    ).rejects.toThrow("Choose a reason");
    await expect(
      rpc(stranger, "report_message", { p_message_id: theirs.id, p_reason: "spam" }),
    ).rejects.toThrow("could not be found");
    await expect(
      rpc(stranger, "report_user", { p_user_id: barber.id, p_reason: "spam" }),
    ).rejects.toThrow("people you have talked with");
    await expect(
      rpc(client, "report_user", { p_user_id: client.id, p_reason: "spam" }),
    ).rejects.toThrow("yourself");
  });

  it("lets someone report a person they talked with", async () => {
    const { client, barber } = await pair();
    const reportId = await rpc(barber, "report_user", {
      p_user_id: client.id,
      p_reason: "safety",
    });
    expect(
      must(await admin.from("reports").select("reported_user_id").eq("id", reportId).single()),
    ).toEqual({ reported_user_id: client.id });
  });

  it("keeps reports and blocks out of reach of the app", async () => {
    const { client, barber, conversationId } = await pair();
    const message = await send(barber, conversationId, "Hi");
    await rpc(client, "report_message", { p_message_id: message.id, p_reason: "spam" });
    await rpc(client, "block_user", { p_user_id: barber.id });

    expect(must(await client.client.from("reports").select("id"))).toEqual([]);
    expect(must(await barber.client.from("reports").select("id"))).toEqual([]);
    expect(must(await barber.client.from("user_blocks").select("blocker_id"))).toEqual([]);
  });
});

describe("blocking", () => {
  it("stops messages both ways and hides the conversation from the blocker", async () => {
    const { client, barber, conversationId } = await pair();
    await send(barber, conversationId, "Before the block");

    await rpc(client, "block_user", { p_user_id: barber.id });

    await expect(send(barber, conversationId, "After the block")).rejects.toThrow(
      "can't message this person",
    );
    await expect(send(client, conversationId, "Me neither")).rejects.toThrow(
      "can't message this person",
    );
    const clientInbox = await client.messages.listThreads(client.id);
    expect(clientInbox.some((thread) => thread.conversationId === conversationId)).toBe(false);
    // The blocked person isn't told; their copy stays, they just can't send.
    const barberInbox = await barber.messages.listThreads(barber.id);
    expect(barberInbox.some((thread) => thread.conversationId === conversationId)).toBe(true);

    expect(await rpc(client, "list_my_blocks")).toEqual([
      expect.objectContaining({ user_id: barber.id, display_name: "Safety Barber" }),
    ]);
  });

  it("brings the conversation back after unblocking", async () => {
    const { client, barber, conversationId } = await pair();
    await rpc(client, "block_user", { p_user_id: barber.id });
    await rpc(client, "unblock_user", { p_user_id: barber.id });

    await send(barber, conversationId, "Back again");
    expect(
      (await client.messages.listThreads(client.id)).some(
        (thread) => thread.conversationId === conversationId,
      ),
    ).toBe(true);
    expect(await rpc(client, "list_my_blocks")).toEqual([]);
  });

  it("only blocks people you have talked with, and never yourself", async () => {
    const { client } = await pair();
    const stranger = await signUp("Unknown");
    await expect(rpc(client, "block_user", { p_user_id: stranger.id })).rejects.toThrow(
      "people you have talked with",
    );
    await expect(rpc(client, "block_user", { p_user_id: client.id })).rejects.toThrow("yourself");
  });

  it("goes away when either account is deleted", async () => {
    const { client, barber } = await pair();
    await rpc(barber, "block_user", { p_user_id: client.id });
    await rpc(client, "delete_my_account");
    expect(
      must(await admin.from("user_blocks").select("blocked_id").eq("blocker_id", barber.id)),
    ).toEqual([]);
  });
});
