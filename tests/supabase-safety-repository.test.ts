import { describe, expect, it, vi } from "vitest";
import {
  REPORT_REASONS,
  createSupabaseSafetyRepository,
  type SafetyClient,
} from "../src/data/supabase-safety-repository";

vi.mock("@/data/supabase-client", () => ({ getSupabaseClient: () => null }));

function makeClient(answer: { data?: unknown; error?: { message: string } | null } = {}) {
  const rpc = vi.fn(async (_name: string, _args?: unknown) => ({
    data: answer.data ?? null,
    error: answer.error ?? null,
  }));
  return { client: { rpc } as unknown as SafetyClient, rpc };
}

describe("safety repository", () => {
  it("reports a message or a person, dropping empty details", async () => {
    const { client, rpc } = makeClient({ data: "report-1" });
    const safety = createSupabaseSafetyRepository(client);
    await safety.reportMessage("message-1", "harassment", "  ");
    await safety.reportUser("user-1", "spam", " Keeps sending links ");
    expect(rpc).toHaveBeenNthCalledWith(1, "report_message", {
      p_message_id: "message-1",
      p_reason: "harassment",
      p_details: null,
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "report_user", {
      p_user_id: "user-1",
      p_reason: "spam",
      p_details: "Keeps sending links",
    });
  });

  it("blocks, unblocks and lists blocked people", async () => {
    const { client, rpc } = makeClient({
      data: [{ user_id: "u1", display_name: "Sam", blocked_at: "2027-01-01T00:00:00Z" }],
    });
    const safety = createSupabaseSafetyRepository(client);
    await safety.blockUser("u1");
    await safety.unblockUser("u1");
    expect(await safety.listBlocked()).toEqual([
      { userId: "u1", displayName: "Sam", blockedAt: "2027-01-01T00:00:00Z" },
    ]);
    expect(rpc.mock.calls.map((call) => call[0])).toEqual([
      "block_user",
      "unblock_user",
      "list_my_blocks",
    ]);
  });

  it("passes on the database's explanation", async () => {
    const { client } = makeClient({ error: { message: "You can't block yourself." } });
    await expect(createSupabaseSafetyRepository(client).blockUser("me")).rejects.toThrow(
      "You can't block yourself.",
    );
  });

  it("offers the same reasons the database accepts", () => {
    expect(REPORT_REASONS.map((reason) => reason.value).sort()).toEqual(
      ["harassment", "inappropriate", "other", "safety", "spam"].sort(),
    );
  });
});
