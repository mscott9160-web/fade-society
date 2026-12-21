import { describe, expect, it, vi } from "vitest";
import {
  createSupabaseMessageRepository,
  type MessageClient,
} from "../src/data/supabase-message-repository";

const row = {
  id: "m1",
  conversation_id: "conversation-1",
  participant_id: "barber-1",
  participant_name: "Morgan",
  body: "See you soon",
  created_at: "2026-08-25T10:00:00Z",
  unread: true,
};

function client(data: unknown[] | null = [row], error: Error | null = null) {
  const calls: unknown[][] = [];
  const value = {
    rpc: vi.fn((name: string, args: Record<string, unknown>) => {
      calls.push([name, args]);
      return Promise.resolve({ data, error });
    }),
  } as unknown as MessageClient;
  return { value, calls };
}

describe("Supabase message repository", () => {
  it("maps thread rows and calls the discovery RPC", async () => {
    const mocked = client();
    await expect(
      createSupabaseMessageRepository(mocked.value).listThreads("user-1"),
    ).resolves.toEqual([
      {
        id: "m1",
        conversationId: "conversation-1",
        participantId: "barber-1",
        participantName: "Morgan",
        body: "See you soon",
        sentAt: row.created_at,
        unread: true,
      },
    ]);
    expect(mocked.calls).toEqual([["list_my_messages", {}]]);
  });

  it("sends with the idempotency key and maps the returned message", async () => {
    const mocked = client([{ ...row, unread: false }]);
    await expect(
      createSupabaseMessageRepository(mocked.value).send(
        "user-1",
        "conversation-1",
        "Hello",
        "key-1",
      ),
    ).resolves.toMatchObject({
      conversationId: "conversation-1",
      participantId: "barber-1",
      body: "See you soon",
      unread: false,
    });
    expect(mocked.calls).toEqual([
      [
        "send_message",
        { p_conversation_id: "conversation-1", p_body: "Hello", p_idempotency_key: "key-1" },
      ],
    ]);
  });

  it("forwards distinct retry keys without inventing local deduplication", async () => {
    const mocked = client([{ ...row, unread: false }]);
    const repository = createSupabaseMessageRepository(mocked.value);
    await repository.send("user-1", "conversation-1", "Hello", "retry-1");
    await repository.send("user-1", "conversation-1", "Hello", "retry-1");
    expect(mocked.calls).toEqual([
      [
        "send_message",
        { p_conversation_id: "conversation-1", p_body: "Hello", p_idempotency_key: "retry-1" },
      ],
      [
        "send_message",
        { p_conversation_id: "conversation-1", p_body: "Hello", p_idempotency_key: "retry-1" },
      ],
    ]);
  });

  it("marks a conversation read and propagates backend errors", async () => {
    const mocked = client([]);
    await expect(
      createSupabaseMessageRepository(mocked.value).markRead("user-1", "conversation-1"),
    ).resolves.toBeUndefined();
    expect(mocked.calls).toEqual([
      ["mark_conversation_read", { p_conversation_id: "conversation-1" }],
    ]);
    await expect(
      createSupabaseMessageRepository(client([], new Error("rpc failed")).value).listThreads(
        "user-1",
      ),
    ).rejects.toThrow("rpc failed");
  });

  it("loads a whole conversation and says who wrote each message", async () => {
    const mocked = client([
      { ...row, id: "m1", sender_id: "user-1", unread: false },
      { ...row, id: "m2", sender_id: "barber-1" },
    ]);
    const loaded = await createSupabaseMessageRepository(mocked.value).listConversation(
      "user-1",
      "conversation-1",
    );
    expect(loaded.map((item) => [item.id, item.fromMe])).toEqual([
      ["m1", true],
      ["m2", false],
    ]);
    expect(mocked.calls).toEqual([
      ["list_conversation_messages", { p_conversation_id: "conversation-1" }],
    ]);
  });

  it("marks an inbox row for a conversation with no messages yet", async () => {
    const mocked = client([
      { ...row, id: "conversation-1", sender_id: "user-1", body: "Start a conversation." },
    ]);
    const [thread] = await createSupabaseMessageRepository(mocked.value).listThreads("user-1");
    expect(thread.placeholder).toBe(true);
  });

  it("rejects missing configuration and empty send responses", async () => {
    await expect(createSupabaseMessageRepository(null).listThreads("user-1")).rejects.toThrow(
      "Supabase is not configured",
    );
    await expect(
      createSupabaseMessageRepository(client([]).value).send("user-1", "barber-1", "Hi", "key"),
    ).rejects.toThrow("returned no message");
  });
});
