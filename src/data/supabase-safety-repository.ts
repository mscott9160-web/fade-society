import { getSupabaseClient } from "./supabase-client";

export const REPORT_REASONS = [
  { value: "harassment", label: "Harassment or threats" },
  { value: "inappropriate", label: "Sexual or offensive content" },
  { value: "spam", label: "Spam or scam" },
  { value: "safety", label: "I feel unsafe" },
  { value: "other", label: "Something else" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["value"];

export type BlockedPerson = { userId: string; displayName: string; blockedAt: string };

export type SafetyRepository = {
  reportMessage: (messageId: string, reason: ReportReason, details?: string) => Promise<void>;
  reportUser: (userId: string, reason: ReportReason, details?: string) => Promise<void>;
  /** They can't message you, you can't message them, and the conversation leaves your inbox. */
  blockUser: (userId: string) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;
  listBlocked: () => Promise<BlockedPerson[]>;
};

type RpcResult = PromiseLike<{ data: unknown; error: { message: string } | null }>;
export type SafetyClient = { rpc: (name: string, args?: Record<string, unknown>) => RpcResult };

export function createSupabaseSafetyRepository(client?: SafetyClient | null): SafetyRepository {
  const configured =
    client === undefined ? (getSupabaseClient() as unknown as SafetyClient | null) : client;
  const call = async (name: string, args?: Record<string, unknown>) => {
    if (!configured) throw new Error("Supabase is not configured");
    const result = await configured.rpc(name, args);
    if (result.error) throw new Error(result.error.message);
    return result.data;
  };
  const note = (details?: string) => details?.trim() || null;

  return {
    reportMessage: async (messageId, reason, details) => {
      await call("report_message", {
        p_message_id: messageId,
        p_reason: reason,
        p_details: note(details),
      });
    },
    reportUser: async (userId, reason, details) => {
      await call("report_user", { p_user_id: userId, p_reason: reason, p_details: note(details) });
    },
    blockUser: async (userId) => {
      await call("block_user", { p_user_id: userId });
    },
    unblockUser: async (userId) => {
      await call("unblock_user", { p_user_id: userId });
    },
    listBlocked: async () => {
      const rows = ((await call("list_my_blocks")) ?? []) as {
        user_id: string;
        display_name: string;
        blocked_at: string;
      }[];
      return rows.map((row) => ({
        userId: row.user_id,
        displayName: row.display_name,
        blockedAt: row.blocked_at,
      }));
    },
  };
}
