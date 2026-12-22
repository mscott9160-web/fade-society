import { describe, expect, it } from "vitest";
import { admin, createStudio, join, must, randomUUID, signUp, type Person } from "./helpers";

async function handleOf(who: Person) {
  return must(await admin.from("barbers").select("handle").eq("id", who.id).single())
    .handle as string;
}

async function setHandle(who: Person, handle: string) {
  const { data, error } = await who.client.rpc("set_my_booking_handle", { p_handle: handle });
  if (error) throw new Error(error.message);
  return data as string;
}

async function newBarber(name: string) {
  const studio = await createStudio(`Link Studio ${randomUUID().slice(0, 8)}`);
  const barber = await signUp(name, "barber");
  await join(barber, studio.id, "barber");
  return barber;
}

describe("booking links", () => {
  it("makes a readable, unique link name from the barber's name", async () => {
    const tag = randomUUID().slice(0, 6);
    const first = await newBarber(`Jordan Fadé ${tag}`);
    const second = await newBarber(`Jordan Fadé ${tag}`);

    expect(await handleOf(first)).toBe(`jordan-fad-${tag}`);
    expect(await handleOf(second)).toBe(`jordan-fad-${tag}-2`);
  });

  it("falls back to 'barber' when the name has nothing usable", async () => {
    const barber = await newBarber("Ø");
    expect(await handleOf(barber)).toMatch(/^barber(-\d+)?$/);
  });

  it("lets a barber change their link name, and checks it", async () => {
    const barber = await newBarber("Link Changer");
    const wanted = `cuts-by-${randomUUID().slice(0, 8)}`;

    expect(await setHandle(barber, `  ${wanted.toUpperCase()} `)).toBe(wanted);
    expect(await handleOf(barber)).toBe(wanted);
    await expect(setHandle(barber, "ab")).rejects.toThrow("3 to 30 characters");
    await expect(setHandle(barber, "bad--name")).rejects.toThrow("single hyphens");
    await expect(setHandle(barber, "-start")).rejects.toThrow("single hyphens");
    await expect(setHandle(barber, "spa ce")).rejects.toThrow("single hyphens");
    expect(await handleOf(barber)).toBe(wanted);

    const audit = must(
      await admin
        .from("audit_events")
        .select("metadata")
        .eq("entity_id", barber.id)
        .eq("event_type", "booking_handle_changed"),
    );
    expect(audit).toHaveLength(1);
  });

  it("refuses a link name another barber has", async () => {
    const taken = await newBarber("Taken Name");
    const other = await newBarber("Other Name");

    await expect(setHandle(other, await handleOf(taken))).rejects.toThrow("taken");
  });

  it("is only for barbers", async () => {
    const client = await signUp("Not A Barber");
    await expect(setHandle(client, `client-${randomUUID().slice(0, 8)}`)).rejects.toThrow(
      "Only barbers",
    );
  });

  it("lets signed-in clients find a barber by link name", async () => {
    const barber = await newBarber("Findable Barber");
    const client = await signUp("Searching Client");
    const handle = await handleOf(barber);

    const { data, error } = await client.client
      .from("barbers")
      .select("id")
      .eq("handle", handle)
      .eq("active", true);
    expect(error).toBeNull();
    expect(data).toEqual([{ id: barber.id }]);
  });
});
