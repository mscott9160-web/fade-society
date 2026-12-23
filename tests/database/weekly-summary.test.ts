import { describe, expect, it } from "vitest";
import { admin, must, signUp } from "./helpers";

type Row = { area: string; measure: string; value: number | null };

describe("weekly summary", () => {
  it("lists the week's numbers for the team", async () => {
    const rows = must(await admin.rpc("weekly_summary")) as Row[];
    const measures = rows.map((row) => row.measure);
    for (const measure of [
      "new accounts",
      "requests made",
      "no-shows",
      "reports not yet resolved",
      "crashes",
    ])
      expect(measures).toContain(measure);
    const before = Number(rows.find((row) => row.measure === "new accounts")?.value);

    await signUp("Counted Client");
    const after = must(await admin.rpc("weekly_summary", { p_days: 7 })) as Row[];
    expect(Number(after.find((row) => row.measure === "new accounts")?.value)).toBeGreaterThan(
      before,
    );
  });

  it("is for the team only", async () => {
    const person = await signUp("Curious Client");
    const { error } = await person.client.rpc("weekly_summary");
    expect(error?.message).toMatch(/permission denied/);
  });
});
