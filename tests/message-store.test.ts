import { describe, expect, it } from "vitest";
import type { Message } from "../src/domain/models";
import { addSentMessage, appendMessage, replaceConversation } from "../src/state/app-store-core";

function message(id: string, conversationId: string, extra: Partial<Message> = {}): Message {
  return {
    id,
    conversationId,
    participantId: "barber-1",
    participantName: "Jordan",
    body: `body ${id}`,
    sentAt: "2026-12-21T15:00:00.000Z",
    unread: false,
    ...extra,
  };
}

describe("message store", () => {
  it("swaps a conversation's newest message for its full history", () => {
    const inbox = [message("a3", "a"), message("b1", "b")];
    const history = [
      message("a1", "a", { fromMe: true }),
      message("a2", "a"),
      message("a3", "a", { fromMe: true }),
    ];
    const next = replaceConversation(inbox, "a", history);
    expect(next.map((item) => item.id)).toEqual(["b1", "a1", "a2", "a3"]);
  });

  it("keeps the inbox entry when a conversation has no messages yet", () => {
    const inbox = [message("a", "a", { placeholder: true })];
    expect(replaceConversation(inbox, "a", [])).toBe(inbox);
  });

  it("marks a sent message as mine and drops the empty-conversation stand-in", () => {
    const inbox = [message("a", "a", { placeholder: true }), message("b1", "b")];
    const next = addSentMessage(inbox, message("a1", "a"));
    expect(next.map((item) => item.id)).toEqual(["b1", "a1"]);
    expect(next.at(-1)?.fromMe).toBe(true);
  });

  it("does not show a retried send twice", () => {
    const once = addSentMessage([], message("a1", "a"));
    expect(addSentMessage(once, message("a1", "a"))).toHaveLength(1);
  });

  it("marks demo messages typed on this device as mine", () => {
    const next = appendMessage([], {
      conversationId: "a",
      participantId: "barber-1",
      participantName: "Jordan",
      body: "On my way",
    });
    expect(next[0]).toMatchObject({ body: "On my way", fromMe: true });
  });
});
