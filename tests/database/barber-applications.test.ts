import { describe, expect, it } from "vitest";
import { admin, createStudio, must, signUp, signedOut, type Person } from "./helpers";

const services = [
  { name: "Skin fade", minutes: 45, price_cents: 4000 },
  { name: "Beard trim", minutes: 20, price_cents: 1500 },
];

function apply(who: Person, changes: Record<string, unknown> = {}) {
  return who.client.rpc("submit_barber_application", {
    p_shop_name: "Crown Cuts",
    p_shop_address: "12 Congress Ave, Austin, TX",
    p_time_zone: "America/Chicago",
    p_phone: "(512) 555-0100",
    p_services: services,
    p_specialty: "Fades",
    ...changes,
  });
}

async function mine(who: Person) {
  const { data, error } = await who.client.rpc("get_my_barber_application");
  if (error) throw new Error(error.message);
  return (data as { status: string; decline_reason: string | null; shop_name: string }[])[0];
}

/** What the team copies from the queue while checking: the time the application was sent. */
async function checkedVersion(who: Person) {
  return must(
    await admin.from("barber_applications").select("submitted_at").eq("user_id", who.id).single(),
  ).submitted_at as string;
}

async function applicationId(who: Person) {
  return must(await admin.from("barber_applications").select("id").eq("user_id", who.id).single())
    .id as string;
}

describe("barber applications", () => {
  it("lets a client apply and change a pending application", async () => {
    const client = await signUp("Hopeful Barber");
    expect((await apply(client)).error).toBeNull();
    expect((await apply(client, { p_shop_name: "Crown Cuts Downtown" })).error).toBeNull();
    expect(await mine(client)).toMatchObject({
      status: "pending",
      shop_name: "Crown Cuts Downtown",
    });
  });

  it("checks the details", async () => {
    const client = await signUp("Careless Applicant");
    const cases: [Record<string, unknown>, string][] = [
      [{ p_shop_name: " " }, "shop's name"],
      [{ p_phone: "12" }, "phone number"],
      [{ p_time_zone: "Mars/Olympus" }, "time zone"],
      [{ p_services: [] }, "at least one service"],
      [{ p_services: [{ name: "Fade", minutes: 2, price_cents: 100 }] }, "between 5 and 480"],
      [{ p_portfolio_url: "javascript:alert(1)" }, "https://"],
    ];
    for (const [change, message] of cases) {
      const { error } = await apply(client, change);
      expect(error?.message).toContain(message);
    }
    expect((await signedOut.rpc("get_my_barber_application")).error).not.toBeNull();
  });

  it("is refused for people who are already barbers", async () => {
    const barber = await signUp("Existing Barber", "barber");
    expect((await apply(barber)).error?.message).toContain("already has barber tools");
  });

  it("keeps the approve and decline steps for the team", async () => {
    const client = await signUp("Impatient Applicant");
    await apply(client);
    const id = await applicationId(client);
    const approve = await client.client.rpc("approve_barber_application", { p_application_id: id });
    const decline = await client.client.rpc("decline_barber_application", {
      p_application_id: id,
      p_reason: "Not now",
    });
    expect(approve.error).not.toBeNull();
    expect(decline.error).not.toBeNull();
    expect(must(await client.client.from("barber_applications").select("id"))).toEqual([]);
    expect(await mine(client)).toMatchObject({ status: "pending" });
  });

  it("approving creates the shop, its services and the barber profile", async () => {
    const client = await signUp("Approved Barber");
    await apply(client);
    const studioId = must(
      await admin.rpc("approve_barber_application", {
        p_application_id: await applicationId(client),
        p_checked_version: await checkedVersion(client),
      }),
    ) as string;

    expect(must(await admin.from("users").select("role").eq("id", client.id).single())).toEqual({
      role: "barber",
    });
    expect(
      must(await admin.from("studios").select("name, timezone").eq("id", studioId).single()),
    ).toEqual({ name: "Crown Cuts", timezone: "America/Chicago" });
    expect(
      must(
        await admin
          .from("services")
          .select("name, price_cents")
          .eq("studio_id", studioId)
          .order("name"),
      ),
    ).toEqual([
      { name: "Beard trim", price_cents: 1500 },
      { name: "Skin fade", price_cents: 4000 },
    ]);
    const profile = must(
      await admin.from("barbers").select("studio_id, active, handle").eq("id", client.id).single(),
    );
    expect(profile).toMatchObject({ studio_id: studioId, active: true });
    expect(profile.handle).toBeTruthy();
    expect(await mine(client)).toMatchObject({ status: "approved" });
    expect((await apply(client)).error).not.toBeNull();
  });

  it("can join an existing shop instead", async () => {
    const shop = await createStudio("Existing Shop");
    const client = await signUp("Joining Barber");
    await apply(client);
    must(
      await admin.rpc("approve_barber_application", {
        p_application_id: await applicationId(client),
        p_checked_version: await checkedVersion(client),
        p_studio_id: shop.id,
      }),
    );
    expect(
      must(await admin.from("barbers").select("studio_id").eq("id", client.id).single()),
    ).toEqual({ studio_id: shop.id });
    expect(must(await admin.from("services").select("id").eq("studio_id", shop.id))).toHaveLength(
      1,
    );
  });

  it("declining shows the reason, and the person can fix and resend", async () => {
    const client = await signUp("Declined Applicant");
    await apply(client);
    const id = await applicationId(client);
    expect(
      (await admin.rpc("decline_barber_application", { p_application_id: id, p_reason: "x" }))
        .error,
    ).not.toBeNull();
    const declined = await admin.rpc("decline_barber_application", {
      p_application_id: id,
      p_reason: "We could not reach you on that number.",
    });
    expect(declined.error).toBeNull();
    expect(await mine(client)).toMatchObject({
      status: "declined",
      decline_reason: "We could not reach you on that number.",
    });
    expect(must(await admin.from("users").select("role").eq("id", client.id).single())).toEqual({
      role: "customer",
    });

    await apply(client, { p_phone: "512-555-0199" });
    expect(await mine(client)).toMatchObject({ status: "pending", decline_reason: null });
  });

  it("refuses approval when the application changed after the team checked it", async () => {
    const client = await signUp("Switching Barber");
    await apply(client);
    const id = await applicationId(client);
    const checked = await checkedVersion(client);
    await new Promise((resolve) => setTimeout(resolve, 20));
    await apply(client, { p_shop_name: "Different Shop", p_phone: "(512) 555-0111" });

    const refused = await admin.rpc("approve_barber_application", {
      p_application_id: id,
      p_checked_version: checked,
    });
    expect(refused.error?.message).toMatch(/changed after you checked it/);
    expect(await mine(client)).toMatchObject({ status: "pending" });

    // After checking the new details, the new time works.
    const approved = await admin.rpc("approve_barber_application", {
      p_application_id: id,
      p_checked_version: await checkedVersion(client),
    });
    expect(approved.error).toBeNull();
    expect(await mine(client)).toMatchObject({ status: "approved", shop_name: "Different Shop" });
  });
});
