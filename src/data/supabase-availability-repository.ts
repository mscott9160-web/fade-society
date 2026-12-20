import type { ProviderAvailabilitySlot } from "@/domain/models";
import type { AvailabilityRepository } from "./repositories";
import { getSupabaseClient } from "./supabase-client";

type SlotRow = {
  id: string;
  barber_id: string;
  starts_at: string;
  ends_at: string;
  available: boolean;
  booked?: boolean;
};
export type AvailabilityClient = {
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: SlotRow[] | null; error: Error | null }>;
};

function mapSlot(row: SlotRow): ProviderAvailabilitySlot {
  return {
    id: row.id,
    barberId: row.barber_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    available: row.available,
    // Only the list reports this. Times just added, removed or reopened are never booked.
    booked: row.booked ?? false,
  };
}

export function createSupabaseAvailabilityRepository(
  client?: AvailabilityClient | null,
): AvailabilityRepository {
  const configuredClient =
    client === undefined ? (getSupabaseClient() as unknown as AvailabilityClient | null) : client;
  async function call(name: string, args: Record<string, unknown>) {
    if (!configuredClient) throw new Error("Supabase is not configured");
    const result = await configuredClient.rpc(name, args);
    if (result.error) throw result.error;
    return (result.data ?? []).map(mapSlot);
  }
  async function callForOne(name: string, args: Record<string, unknown>, message: string) {
    const [slot] = await call(name, args);
    if (!slot) throw new Error(message);
    return slot;
  }
  return {
    listProviderSlots: (_userId, barberId, from, to) =>
      call("list_provider_availability", { p_barber_id: barberId, p_from: from, p_to: to }),
    addProviderSlot: (_userId, barberId, startsAt, endsAt) =>
      callForOne(
        "add_provider_availability",
        { p_barber_id: barberId, p_starts_at: startsAt, p_ends_at: endsAt },
        "Add availability RPC returned no slot",
      ),
    removeProviderSlot: (_userId, slotId) =>
      callForOne(
        "remove_provider_availability",
        { p_slot_id: slotId },
        "Remove availability RPC returned no slot",
      ),
    reopenProviderSlot: (_userId, slotId) =>
      callForOne(
        "reopen_provider_availability",
        { p_slot_id: slotId },
        "Reopen availability RPC returned no slot",
      ),
  };
}
