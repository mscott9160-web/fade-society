import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAvailabilityRepository } from "../../src/data/supabase-availability-repository";
import { createSupabaseBookingRepository } from "../../src/data/supabase-booking-repository";
import { createSupabaseMessageRepository } from "../../src/data/supabase-message-repository";
import type { Role } from "../../src/domain/models";

function setting(name: string) {
  // eslint-disable-next-line expo/no-dynamic-env-var -- runs in Node, not in the app
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run npm run test:database.`);
  return value;
}

const url = setting("TEST_SUPABASE_URL");
// These tests create and delete accounts, so refuse to run anywhere but this computer.
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname))
  throw new Error("Database tests only run against a local Supabase.");

const options = { auth: { persistSession: false, autoRefreshToken: false } };

export const admin = createClient(url, setting("TEST_SUPABASE_SERVICE_ROLE_KEY"), options);
export const signedOut = createClient(url, setting("TEST_SUPABASE_ANON_KEY"), options);

export function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null || result.data === undefined) throw new Error("No data returned");
  return result.data;
}

export type Person = {
  id: string;
  client: SupabaseClient;
  bookings: ReturnType<typeof createSupabaseBookingRepository>;
  slots: ReturnType<typeof createSupabaseAvailabilityRepository>;
  messages: ReturnType<typeof createSupabaseMessageRepository>;
};

export async function signUp(name: string, role: Role = "customer"): Promise<Person> {
  const client = createClient(url, setting("TEST_SUPABASE_ANON_KEY"), options);
  const { data, error } = await client.auth.signUp({
    email: `${randomUUID()}@example.com`,
    password: randomUUID(),
    options: { data: { display_name: name } },
  });
  if (error || !data.user) throw error ?? new Error("Sign up returned no user");
  const id = data.user.id;
  if (role !== "customer")
    must(await admin.from("users").update({ role }).eq("id", id).select("id").single());
  return {
    id,
    client,
    bookings: createSupabaseBookingRepository(client as never),
    slots: createSupabaseAvailabilityRepository(client as never),
    messages: createSupabaseMessageRepository(client as never),
  };
}

export async function createStudio(name: string) {
  const studio = must(
    await admin.from("studios").insert({ name, address: "1 Test Street" }).select("id").single(),
  );
  const service = must(
    await admin
      .from("services")
      .insert({ studio_id: studio.id, name: "Fade", duration_minutes: 45, price_cents: 4500 })
      .select("id")
      .single(),
  );
  return { id: studio.id as string, serviceId: service.id as string };
}

export async function join(person: Person, studioId: string, role: "barber" | "owner" | "admin") {
  must(
    await admin
      .from("studio_memberships")
      .insert({ studio_id: studioId, user_id: person.id, membership_role: role })
      .select("user_id")
      .single(),
  );
  if (role === "barber")
    must(
      await admin
        .from("barbers")
        .insert({ id: person.id, studio_id: studioId })
        .select("id")
        .single(),
    );
}

let hour = 0;
/** A one-hour slot at least two days away that no other test uses. */
export function nextTime() {
  const start = new Date();
  start.setUTCHours(start.getUTCHours() + 48 + hour++, 0, 0, 0);
  return { start: start.toISOString(), end: new Date(start.getTime() + 3600000).toISOString() };
}

/** Adds an open slot directly, so booking tests do not depend on the schedule functions. */
export async function openSlot(barberId: string) {
  const { start, end } = nextTime();
  const slot = must(
    await admin
      .from("availability_slots")
      .insert({ barber_id: barberId, starts_at: start, ends_at: end })
      .select("id")
      .single(),
  );
  return { id: slot.id as string, start, end };
}

export async function slotState(id: string): Promise<"open" | "closed" | "removed"> {
  const { data, error } = await admin
    .from("availability_slots")
    .select("available")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? (data.available ? "open" : "closed") : "removed";
}

export { randomUUID };
