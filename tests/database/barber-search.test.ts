import { describe, expect, it } from "vitest";
import {
  admin,
  createStudio,
  join,
  must,
  openSlot,
  randomUUID,
  signUp,
  signedOut,
} from "./helpers";

type Row = { barber_id: string; next_open_at: string | null; service_names: string[] };

async function details(who: Awaited<ReturnType<typeof signUp>>) {
  const { data, error } = await who.client.rpc("list_barber_search_details");
  if (error) throw new Error(error.message);
  return data as Row[];
}

describe("barber search details", () => {
  it("gives each barber's next open time and services", async () => {
    const studio = await createStudio(`Search Studio ${randomUUID().slice(0, 8)}`);
    must(
      await admin
        .from("services")
        .insert({
          studio_id: studio.id,
          name: "Beard Trim",
          duration_minutes: 20,
          price_cents: 2000,
        })
        .select("id"),
    );
    const open = await signUp("Open Barber", "barber");
    const empty = await signUp("Empty Barber", "barber");
    await join(open, studio.id, "barber");
    await join(empty, studio.id, "barber");
    const slot = await openSlot(open.id);
    const client = await signUp("Searching Client");

    const rows = await details(client);
    const openRow = rows.find((row) => row.barber_id === open.id);
    expect(openRow?.service_names).toEqual(["Beard Trim", "Fade"]);
    expect(new Date(openRow!.next_open_at!).toISOString()).toBe(slot.start);
    expect(rows.find((row) => row.barber_id === empty.id)?.next_open_at).toBeNull();
  });

  it("leaves out inactive barbers and refuses signed-out callers", async () => {
    const studio = await createStudio(`Hidden Studio ${randomUUID().slice(0, 8)}`);
    const hidden = await signUp("Hidden Barber", "barber");
    await join(hidden, studio.id, "barber");
    must(await admin.from("barbers").update({ active: false }).eq("id", hidden.id).select("id"));
    const client = await signUp("Another Client");

    expect((await details(client)).map((row) => row.barber_id)).not.toContain(hidden.id);
    const { error } = await signedOut.rpc("list_barber_search_details");
    expect(error).not.toBeNull();
  });
});
