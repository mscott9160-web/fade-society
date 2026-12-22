import { getSupabaseClient } from "./supabase-client";

export type PhonePlatform = "ios" | "android";

export type ReminderRepository = {
  /** Whether this person gets appointment reminders (on unless they turned it off). */
  getRemindersEnabled: () => Promise<boolean>;
  setRemindersEnabled: (enabled: boolean) => Promise<boolean>;
  /** Links this phone to the signed-in account so reminders reach it. */
  registerPushToken: (token: string, platform: PhonePlatform) => Promise<void>;
  /** Stops reminders reaching this phone, e.g. on sign-out. */
  unregisterPushToken: (token: string) => Promise<void>;
};

type RpcResult<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;

export type ReminderClient = {
  rpc: {
    (name: "get_reminders_enabled"): RpcResult<boolean>;
    (name: "set_reminders_enabled", args: { p_enabled: boolean }): RpcResult<boolean>;
    (
      name: "register_push_token",
      args: { p_token: string; p_platform: PhonePlatform },
    ): RpcResult<null>;
    (name: "unregister_push_token", args: { p_token: string }): RpcResult<null>;
  };
};

export function createSupabaseReminderRepository(
  client?: ReminderClient | null,
): ReminderRepository {
  const configured =
    client === undefined ? (getSupabaseClient() as unknown as ReminderClient | null) : client;
  const requireClient = () => {
    if (!configured) throw new Error("Supabase is not configured");
    return configured;
  };
  const fail = (error: { message: string }) => {
    throw new Error(error.message);
  };

  return {
    getRemindersEnabled: async () => {
      const result = await requireClient().rpc("get_reminders_enabled");
      if (result.error) fail(result.error);
      return result.data !== false;
    },
    setRemindersEnabled: async (enabled) => {
      const result = await requireClient().rpc("set_reminders_enabled", { p_enabled: enabled });
      if (result.error) fail(result.error);
      return result.data ?? enabled;
    },
    registerPushToken: async (token, platform) => {
      const result = await requireClient().rpc("register_push_token", {
        p_token: token,
        p_platform: platform,
      });
      if (result.error) fail(result.error);
    },
    unregisterPushToken: async (token) => {
      const result = await requireClient().rpc("unregister_push_token", { p_token: token });
      if (result.error) fail(result.error);
    },
  };
}
