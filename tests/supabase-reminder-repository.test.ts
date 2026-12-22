import { describe, expect, it, vi } from "vitest";
import {
  createSupabaseReminderRepository,
  type ReminderClient,
} from "../src/data/supabase-reminder-repository";

vi.mock("@/data/supabase-client", () => ({ getSupabaseClient: () => null }));

function makeClient(answer: { data?: unknown; error?: { message: string } | null } = {}) {
  const rpc = vi.fn(async () => ({ data: answer.data ?? null, error: answer.error ?? null }));
  return { client: { rpc } as unknown as ReminderClient, rpc };
}

describe("reminder repository", () => {
  it("reads and changes the reminder setting", async () => {
    const off = makeClient({ data: false });
    expect(await createSupabaseReminderRepository(off.client).getRemindersEnabled()).toBe(false);
    expect(off.rpc).toHaveBeenCalledWith("get_reminders_enabled");

    const on = makeClient({ data: true });
    expect(await createSupabaseReminderRepository(on.client).setRemindersEnabled(true)).toBe(true);
    expect(on.rpc).toHaveBeenCalledWith("set_reminders_enabled", { p_enabled: true });
  });

  it("links and unlinks a phone", async () => {
    const { client, rpc } = makeClient();
    const repository = createSupabaseReminderRepository(client);
    await repository.registerPushToken("ExponentPushToken[a]", "ios");
    await repository.unregisterPushToken("ExponentPushToken[a]");
    expect(rpc).toHaveBeenNthCalledWith(1, "register_push_token", {
      p_token: "ExponentPushToken[a]",
      p_platform: "ios",
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "unregister_push_token", {
      p_token: "ExponentPushToken[a]",
    });
  });

  it("passes on the database's explanation", async () => {
    const { client } = makeClient({ error: { message: "That phone address is not valid." } });
    await expect(
      createSupabaseReminderRepository(client).registerPushToken("bad", "android"),
    ).rejects.toThrow("That phone address is not valid.");
  });

  it("explains when the live app is not set up", async () => {
    await expect(createSupabaseReminderRepository(null).getRemindersEnabled()).rejects.toThrow(
      "Supabase is not configured",
    );
  });
});
