import type { Booking, BookingStatus } from "@/domain/models";
import type { BookingRepository, CreateBookingInput } from "./repositories";
import { CANCELLATION_POLICY } from "../domain/cancellation";
import { cleanTimeZone } from "../domain/time-zone";
import { getSupabaseClient } from "./supabase-client";

const UNAVAILABLE = "Unavailable";
// Past appointments outlive deleted accounts; the person's id is then null.
export const DELETED_CLIENT = "Deleted client";
export const FORMER_BARBER = "Former barber";
const BOOKING_TIMEOUT_MS = 15000;
const BOOKING_SELECT =
  "id, customer_id, service_id, barber_id, studio_id, starts_at, price_cents, status, confirmation_code, services(name), customer:users!bookings_customer_id_fkey(display_name), barbers(users(display_name)), studios(name, timezone)";

type StudioRef = { name: string; timezone?: string | null };

type BookingRow = {
  id: string;
  customer_id: string | null;
  service_id: string;
  barber_id: string | null;
  studio_id: string;
  starts_at: string;
  price_cents: number;
  status: string;
  confirmation_code: string;
  services: { name: string } | { name: string }[] | null;
  customer: { display_name: string } | { display_name: string }[] | null;
  barbers:
    | { users: { display_name: string } | { display_name: string }[] | null }
    | { users: { display_name: string } | { display_name: string }[] | null }[]
    | null;
  studios: StudioRef | StudioRef[] | null;
};

type ProviderBookingRow = Omit<BookingRow, "services" | "customer" | "barbers" | "studios"> & {
  service_name: string | null;
  customer_name: string | null;
  barber_name: string | null;
  studio_name: string | null;
};

type QueryResult<Row> = { data: Row[] | null; error: Error | null };
type BookingQuery<Row> = PromiseLike<QueryResult<Row>> & {
  select: (columns: string) => BookingQuery<Row>;
  eq: (column: string, value: string) => BookingQuery<Row>;
  limit: (count: number) => BookingQuery<Row>;
};

export type BookingClient = {
  from: <Row>(table: string) => BookingQuery<Row>;
  rpc: <Row>(name: string, args: Record<string, unknown>) => PromiseLike<QueryResult<Row>>;
};

function requireClient(client: BookingClient | null): BookingClient {
  if (!client) throw new Error("Supabase is not configured");
  return client;
}

function throwIfError(error: unknown): void {
  if (!error) return;
  if (error instanceof Error) throw error;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  )
    throw new Error(error.message);
  throw new Error("The booking service returned an unknown error");
}

async function withTimeout<T>(request: PromiseLike<T>): Promise<T> {
  return Promise.race([
    Promise.resolve(request),
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error("The booking service took too long to respond. Please try again.")),
        BOOKING_TIMEOUT_MS,
      ),
    ),
  ]);
}

function first<Row>(value: Row | Row[] | null): Row | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function mapBooking(row: BookingRow): Booking {
  const service = first(row.services);
  const customer = first(row.customer);
  const barber = first(row.barbers);
  const studio = first(row.studios);
  const user = first(barber?.users ?? null);

  if (
    !["pending", "confirmed", "declined", "failed", "cancelled", "completed", "no_show"].includes(
      row.status,
    )
  ) {
    throw new Error(`Invalid booking status: ${row.status}`);
  }

  return {
    id: row.id,
    customerName: row.customer_id ? (customer?.display_name ?? UNAVAILABLE) : DELETED_CLIENT,
    serviceId: row.service_id,
    serviceName: service?.name ?? UNAVAILABLE,
    barberId: row.barber_id ?? "",
    barberName: row.barber_id ? (user?.display_name ?? UNAVAILABLE) : FORMER_BARBER,
    studioId: row.studio_id,
    studioName: studio?.name ?? UNAVAILABLE,
    timeZone: cleanTimeZone(studio?.timezone),
    startsAt: row.starts_at,
    confirmationCode: row.confirmation_code,
    status: row.status as BookingStatus,
    price: row.price_cents / 100,
    cancellationPolicy: CANCELLATION_POLICY,
  };
}

function mapProviderBooking(row: ProviderBookingRow): Booking {
  return mapBooking({
    ...row,
    services: row.service_name ? { name: row.service_name } : null,
    customer: row.customer_name ? { display_name: row.customer_name } : null,
    barbers: row.barber_name ? { users: { display_name: row.barber_name } } : null,
    studios: row.studio_name ? { name: row.studio_name } : null,
  });
}

function requireSingle<Row>(rows: Row[] | null, message: string): Row {
  if (!rows || rows.length === 0) throw new Error(message);
  if (rows.length > 1) throw new Error("Supabase returned multiple booking rows");
  return rows[0];
}

export function createSupabaseBookingRepository(client?: BookingClient | null): BookingRepository {
  const configuredClient =
    client === undefined ? (getSupabaseClient() as unknown as BookingClient | null) : client;
  const supabase = () => requireClient(configuredClient);

  const hydrate = async (bookingId: string): Promise<Booking> => {
    const result = await withTimeout(
      supabase().from<BookingRow>("bookings").select(BOOKING_SELECT).eq("id", bookingId).limit(1),
    );
    throwIfError(result.error);
    return mapBooking(requireSingle(result.data, "Created booking could not be read"));
  };

  // Owners and admins cannot read bookings directly, so provider reads go through the RPC.
  const hydrateForProvider = async (bookingId: string): Promise<Booking> => {
    const result = await withTimeout(
      supabase().rpc<ProviderBookingRow>("get_provider_booking", { p_booking_id: bookingId }),
    );
    throwIfError(result.error);
    return mapProviderBooking(requireSingle(result.data, "Booking not found"));
  };

  return {
    listMine: async (_userId) => {
      const result = await supabase().from<BookingRow>("bookings").select(BOOKING_SELECT);
      throwIfError(result.error);
      return (result.data ?? []).map(mapBooking);
    },

    listForProvider: async (_userId) => {
      const result = await withTimeout(
        supabase().rpc<ProviderBookingRow>("list_provider_bookings", {}),
      );
      throwIfError(result.error);
      return (result.data ?? []).map(mapProviderBooking);
    },

    getById: async (_userId, bookingId) => hydrate(bookingId),

    getForProvider: async (_userId, bookingId) => hydrateForProvider(bookingId),

    create: async (_userId, input: CreateBookingInput, idempotencyKey) => {
      const result = await withTimeout(
        supabase().rpc<BookingRow>("create_booking", {
          p_service_id: input.serviceId,
          p_barber_id: input.barberId,
          p_starts_at: input.startsAt,
          p_idempotency_key: idempotencyKey,
        }),
      );
      throwIfError(result.error);
      const row = requireSingle(result.data, "Create booking RPC returned no booking");
      return hydrate(row.id);
    },

    updateStatus: async (_userId, bookingId, status, keepTimeOpen = false) => {
      const result = await withTimeout(
        supabase().rpc<BookingRow>("update_booking_status", {
          p_booking_id: bookingId,
          p_status: status,
          p_keep_time_open: keepTimeOpen,
        }),
      );
      throwIfError(result.error);
      const row = requireSingle(result.data, "Update booking status RPC returned no booking");
      return hydrateForProvider(row.id);
    },

    reschedule: async (_userId, bookingId, startsAt) => {
      const result = await withTimeout(
        supabase().rpc<BookingRow>("reschedule_my_booking", {
          p_booking_id: bookingId,
          p_starts_at: startsAt,
        }),
      );
      throwIfError(result.error);
      const row = requireSingle(result.data, "Reschedule returned no booking");
      return hydrate(row.id);
    },
    cancel: async (_userId, bookingId) => {
      const result = await withTimeout(
        supabase().rpc<BookingRow>("cancel_my_booking", { p_booking_id: bookingId }),
      );
      throwIfError(result.error);
      const row = requireSingle(result.data, "Cancellation returned no booking");
      return hydrate(row.id);
    },
  };
}
