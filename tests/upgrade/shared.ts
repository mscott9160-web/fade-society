// Shared by the upgrade rehearsal (npm run rehearse:upgrade). See docs/update-day.md.
import { readFileSync, writeFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function setting(name: string) {
  // eslint-disable-next-line expo/no-dynamic-env-var -- runs in Node, not in the app
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Run npm run rehearse:upgrade.`);
  return value;
}

const url = setting("TEST_SUPABASE_URL");
// The rehearsal creates and changes accounts, so refuse to run anywhere but this computer.
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname))
  throw new Error("The upgrade rehearsal only runs against a local Supabase.");

const options = { auth: { persistSession: false, autoRefreshToken: false } };

export const admin = createClient(url, setting("TEST_SUPABASE_SERVICE_ROLE_KEY"), options);

export function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null || result.data === undefined) throw new Error("No data returned");
  return result.data;
}

export async function signIn(email: string, password: string): Promise<SupabaseClient> {
  const client = createClient(url, setting("TEST_SUPABASE_ANON_KEY"), options);
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`${email} could not sign in: ${error.message}`);
  return client;
}

/** What the "before" step made, so the "after" step can check it survived. */
export type RehearsalState = {
  people: Record<string, { id: string; email: string; password: string; name: string }>;
  studioId: string;
  serviceId: string;
  bookings: Record<
    string,
    { id: string; status: string; startsAt: string; confirmationCode: string | null }
  >;
  conversationId: string;
  messageBodies: string[];
  counts: Record<string, number>;
};

/** The tables that existed at update 20. Their rows must all still be there afterwards. */
export const TABLES_AT_UPDATE_20 = [
  "users",
  "studios",
  "services",
  "barbers",
  "studio_memberships",
  "availability_rules",
  "availability_slots",
  "bookings",
  "conversations",
  "conversation_members",
  "messages",
  "conversation_read_state",
  "audit_events",
] as const;

export async function countRows(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of TABLES_AT_UPDATE_20) {
    const { count, error } = await admin.from(table).select("*", { count: "exact", head: true });
    if (error) throw new Error(`${table}: ${error.message}`);
    counts[table] = count ?? 0;
  }
  return counts;
}

const stateFile = () => setting("UPGRADE_STATE_FILE");
export const saveState = (state: RehearsalState) =>
  writeFileSync(stateFile(), JSON.stringify(state, null, 2));
export const loadState = (): RehearsalState => JSON.parse(readFileSync(stateFile(), "utf8"));
