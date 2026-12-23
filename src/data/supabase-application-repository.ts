import type { ApplicationService } from "@/domain/barber-application";
import { getSupabaseClient } from "./supabase-client";

export type BarberApplication = {
  status: "pending" | "approved" | "declined";
  shopName: string;
  shopAddress: string;
  timeZone: string;
  specialty?: string;
  phone: string;
  portfolioUrl?: string;
  note?: string;
  services: ApplicationService[];
  declineReason?: string;
  submittedAt: string;
};

export type ApplicationInput = Omit<BarberApplication, "status" | "declineReason" | "submittedAt">;

export type ApplicationRepository = {
  /** The signed-in person's application, if they have sent one. */
  getMyApplication: () => Promise<BarberApplication | null>;
  /** Sends a new application or updates the current one, which puts it back in the queue. */
  submitApplication: (input: ApplicationInput) => Promise<void>;
};

type RpcResult = PromiseLike<{ data: unknown; error: { message: string } | null }>;
export type ApplicationClient = {
  rpc: (name: string, args?: Record<string, unknown>) => RpcResult;
};

type ApplicationRow = {
  status: BarberApplication["status"];
  shop_name: string;
  shop_address: string;
  time_zone: string;
  specialty: string | null;
  phone: string;
  portfolio_url: string | null;
  note: string | null;
  services: ApplicationService[] | null;
  decline_reason: string | null;
  submitted_at: string;
};

export function createSupabaseApplicationRepository(
  client?: ApplicationClient | null,
): ApplicationRepository {
  const configured =
    client === undefined ? (getSupabaseClient() as unknown as ApplicationClient | null) : client;
  const call = async (name: string, args?: Record<string, unknown>) => {
    if (!configured) throw new Error("Supabase is not configured");
    const result = await configured.rpc(name, args);
    if (result.error) throw new Error(result.error.message);
    return result.data;
  };
  const optional = (value?: string) => value?.trim() || null;

  return {
    getMyApplication: async () => {
      const rows = ((await call("get_my_barber_application")) ?? []) as ApplicationRow[];
      const row = rows[0];
      if (!row) return null;
      return {
        status: row.status,
        shopName: row.shop_name,
        shopAddress: row.shop_address,
        timeZone: row.time_zone,
        specialty: row.specialty ?? undefined,
        phone: row.phone,
        portfolioUrl: row.portfolio_url ?? undefined,
        note: row.note ?? undefined,
        services: row.services ?? [],
        declineReason: row.decline_reason ?? undefined,
        submittedAt: row.submitted_at,
      };
    },
    submitApplication: async (input) => {
      await call("submit_barber_application", {
        p_shop_name: input.shopName.trim(),
        p_shop_address: input.shopAddress.trim(),
        p_time_zone: input.timeZone,
        p_phone: input.phone.trim(),
        p_services: input.services,
        p_specialty: optional(input.specialty),
        p_portfolio_url: optional(input.portfolioUrl),
        p_note: optional(input.note),
      });
    },
  };
}
