import type { BarberSearchDetails } from "@/domain/barber-search";
import { getSupabaseClient } from "./supabase-client";

type RpcResult = PromiseLike<{ data: unknown; error: { message: string } | null }>;
export type SearchClient = { rpc: (name: string) => RpcResult };

type DetailsRow = {
  barber_id: string;
  next_open_at: string | null;
  service_names: string[] | null;
};

export type SearchRepository = {
  /** Next open time and services for every active barber. */
  listSearchDetails: () => Promise<BarberSearchDetails[]>;
};

export function createSupabaseSearchRepository(client?: SearchClient | null): SearchRepository {
  const configured =
    client === undefined ? (getSupabaseClient() as unknown as SearchClient | null) : client;
  return {
    listSearchDetails: async () => {
      if (!configured) throw new Error("Supabase is not configured");
      const result = await configured.rpc("list_barber_search_details");
      if (result.error) throw new Error(result.error.message);
      return ((result.data ?? []) as DetailsRow[]).map((row) => ({
        barberId: row.barber_id,
        nextOpenAt: row.next_open_at ?? undefined,
        serviceNames: row.service_names ?? [],
      }));
    },
  };
}
