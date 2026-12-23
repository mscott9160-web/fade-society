import { describe, expect, it } from "vitest";
import { admin, must, randomUUID, signUp, signedOut } from "./helpers";

const send = (client: typeof signedOut, message: string, extra: Record<string, unknown> = {}) =>
  client.rpc("report_app_error", { p_message: message, p_platform: "ios", ...extra });

describe("crash reports", () => {
  it("keeps a report with who sent it, cut to size, readable only by the team", async () => {
    const person = await signUp("Crashing Client");
    const tag = randomUUID();
    expect(
      (await send(person.client, `TypeError ${tag}`, { p_stack: "x".repeat(9000), p_fatal: true }))
        .error,
    ).toBeNull();

    const row = must(
      await admin
        .from("app_errors")
        .select("user_id, stack, fatal, platform")
        .eq("message", `TypeError ${tag}`)
        .single(),
    );
    expect(row).toMatchObject({ user_id: person.id, fatal: true, platform: "ios" });
    expect(row.stack).toHaveLength(4000);
    expect(must(await person.client.from("app_errors").select("id"))).toEqual([]);
  });

  it("takes reports from signed-out phones", async () => {
    const tag = randomUUID();
    expect((await send(signedOut, `Startup crash ${tag}`)).error).toBeNull();
    const rows = must(
      await admin.from("app_errors").select("user_id").eq("message", `Startup crash ${tag}`),
    );
    expect(rows).toEqual([{ user_id: null }]);
  });

  it("keeps at most 20 an hour from one person", async () => {
    const person = await signUp("Crash Loop");
    for (let n = 0; n < 25; n++) await send(person.client, `Loop ${n}`);
    const { count } = await admin
      .from("app_errors")
      .select("id", { count: "exact", head: true })
      .eq("user_id", person.id);
    expect(count).toBe(20);
  });
});
