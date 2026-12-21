import { describe, expect, it, vi } from "vitest";
import {
  createSupabaseBookingRepository,
  type BookingClient,
} from "../src/data/supabase-booking-repository";

type Call = { method: string; args: unknown[] };

function query<Row>(data: Row[] | null, error: Error | null, calls: Call[]) {
  const builder = {
    select: (columns: string) => {
      calls.push({ method: "select", args: [columns] });
      return builder;
    },
    eq: (column: string, value: string) => {
      calls.push({ method: "eq", args: [column, value] });
      return builder;
    },
    limit: (count: number) => {
      calls.push({ method: "limit", args: [count] });
      return builder;
    },
    then: (resolve: (result: { data: Row[] | null; error: Error | null }) => unknown) =>
      Promise.resolve(resolve({ data, error })),
  };
  return builder;
}

function makeClient(
  rows: unknown[],
  rpcRows: unknown[] | null = [],
  rpcError: Error | null = null,
) {
  const calls: Call[] = [];
  const client = {
    from: vi.fn((table: string) => query(table === "bookings" ? rows : [], null, calls)),
    rpc: vi.fn((name: string, args: Record<string, unknown>) => {
      calls.push({ method: "rpc", args: [name, args] });
      return Promise.resolve({ data: rpcRows, error: rpcError });
    }),
  } as unknown as BookingClient;
  return { client, calls };
}

const bookingRow = {
  id: "booking-1",
  customer_id: "customer-1",
  service_id: "service-1",
  barber_id: "barber-1",
  studio_id: "studio-1",
  starts_at: "2026-08-24T10:00:00Z",
  price_cents: 4250,
  status: "no_show",
  confirmation_code: "FS-BOOKING1",
  services: { name: "Skin fade" },
  barbers: { users: { display_name: "Morgan" } },
  studios: { name: "Northline", timezone: "America/Chicago" },
};

describe("Supabase booking repository", () => {
  it("maps joined booking DTOs, converts cents, and marks backend-only fields unavailable", async () => {
    const { client, calls } = makeClient([bookingRow]);
    await expect(createSupabaseBookingRepository(client).listMine("caller-id")).resolves.toEqual([
      {
        id: "booking-1",
        customerName: "Unavailable",
        serviceId: "service-1",
        serviceName: "Skin fade",
        barberId: "barber-1",
        barberName: "Morgan",
        studioId: "studio-1",
        studioName: "Northline",
        timeZone: "America/Chicago",
        startsAt: "2026-08-24T10:00:00Z",
        confirmationCode: "FS-BOOKING1",
        status: "no_show",
        price: 42.5,
        cancellationPolicy: "Free cancellation up to 24 hours before your appointment.",
      },
    ]);
    expect(calls).toContainEqual({
      method: "select",
      args: [
        "id, customer_id, service_id, barber_id, studio_id, starts_at, price_cents, status, confirmation_code, services(name), customer:users!bookings_customer_id_fkey(display_name), barbers(users(display_name)), studios(name, timezone)",
      ],
    });
    expect(calls).not.toContainEqual({ method: "eq", args: ["customer_id", "caller-id"] });
  });

  it("loads provider bookings only through the provider read RPC", async () => {
    const { client, calls } = makeClient(
      [],
      [
        {
          ...bookingRow,
          service_name: "Skin fade",
          customer_name: "Jordan Lee",
          barber_name: "Morgan",
          studio_name: "Northline",
        },
      ],
    );
    await expect(
      createSupabaseBookingRepository(client).listForProvider("barber-id"),
    ).resolves.toMatchObject([{ id: "booking-1", customerName: "Jordan Lee" }]);
    expect(calls).toContainEqual({ method: "rpc", args: ["list_provider_bookings", {}] });
    expect(client.from).not.toHaveBeenCalled();
  });

  it("loads provider booking detail only through the provider read RPC", async () => {
    const { client, calls } = makeClient(
      [],
      [
        {
          ...bookingRow,
          service_name: "Skin fade",
          customer_name: "Jordan Lee",
          barber_name: "Morgan",
          studio_name: "Northline",
        },
      ],
    );
    await expect(
      createSupabaseBookingRepository(client).getForProvider?.("owner-id", "booking-1"),
    ).resolves.toMatchObject({ id: "booking-1" });
    expect(calls).toContainEqual({
      method: "rpc",
      args: ["get_provider_booking", { p_booking_id: "booking-1" }],
    });
    expect(client.from).not.toHaveBeenCalled();
  });

  it("passes the exact create_booking args and hydrates the setof row", async () => {
    const { client, calls } = makeClient([bookingRow], [{ id: "booking-1" }]);
    await expect(
      createSupabaseBookingRepository(client).create(
        "caller-id",
        {
          serviceId: "service-1",
          barberId: "barber-1",
          startsAt: "2026-08-24T10:00:00Z",
        },
        "idem-1",
      ),
    ).resolves.toMatchObject({ id: "booking-1", serviceName: "Skin fade" });
    expect(calls).toContainEqual({
      method: "rpc",
      args: [
        "create_booking",
        {
          p_service_id: "service-1",
          p_barber_id: "barber-1",
          p_starts_at: "2026-08-24T10:00:00Z",
          p_idempotency_key: "idem-1",
        },
      ],
    });
    expect(calls.filter(({ method }) => method === "select")).toHaveLength(1);
  });

  it.each([
    ["empty RPC response", [], "Create booking RPC returned no booking"],
    [
      "multiple RPC rows",
      [{ id: "one" }, { id: "two" }],
      "Supabase returned multiple booking rows",
    ],
  ])("rejects %s without a local fallback", async (_label, rpcRows, message) => {
    const { client } = makeClient([bookingRow], rpcRows);
    await expect(
      createSupabaseBookingRepository(client).create(
        "caller-id",
        { serviceId: "s", barberId: "b", startsAt: "t" },
        "key",
      ),
    ).rejects.toThrow(message);
  });

  it("propagates RPC and read errors", async () => {
    const rpcError = new Error("rpc failed");
    const { client } = makeClient([], [], rpcError);
    await expect(
      createSupabaseBookingRepository(client).create(
        "u",
        { serviceId: "s", barberId: "b", startsAt: "t" },
        "k",
      ),
    ).rejects.toThrow("rpc failed");

    const readError = new Error("read failed");
    const readClient = {
      from: vi.fn(() => query([], readError, [])),
      rpc: vi.fn(() => Promise.resolve({ data: [{ id: "b" }], error: null })),
    } as unknown as BookingClient;
    await expect(
      createSupabaseBookingRepository(readClient).create(
        "u",
        { serviceId: "s", barberId: "b", startsAt: "t" },
        "k",
      ),
    ).rejects.toThrow("read failed");
  });

  it("rejects statuses outside the domain contract", async () => {
    const { client } = makeClient([{ ...bookingRow, status: "bogus" }]);
    await expect(createSupabaseBookingRepository(client).listMine("u")).rejects.toThrow(
      "Invalid booking status: bogus",
    );
  });

  it("calls customer booking change RPCs and rejects missing configuration", async () => {
    const { client, calls } = makeClient([bookingRow], [{ id: "booking-1" }]);
    const repository = createSupabaseBookingRepository(client);
    await repository.cancel("u", "booking-1");
    await repository.reschedule("u", "booking-1", "2026-08-25T10:00:00Z");
    expect(calls).toContainEqual({
      method: "rpc",
      args: ["cancel_my_booking", { p_booking_id: "booking-1" }],
    });
    expect(calls).toContainEqual({
      method: "rpc",
      args: [
        "reschedule_my_booking",
        { p_booking_id: "booking-1", p_starts_at: "2026-08-25T10:00:00Z" },
      ],
    });
    const missingRepository = createSupabaseBookingRepository(null);
    await expect(missingRepository.listMine("u")).rejects.toThrow("Supabase is not configured");
  });

  it("sends provider status changes through the server-authoritative RPC", async () => {
    const { client, calls } = makeClient([], [bookingRow]);
    await expect(
      createSupabaseBookingRepository(client).updateStatus("barber-1", "booking-1", "completed"),
    ).resolves.toMatchObject({ id: "booking-1" });
    expect(calls).toContainEqual({
      method: "rpc",
      args: [
        "update_booking_status",
        {
          p_booking_id: "booking-1",
          p_status: "completed",
          p_keep_time_open: false,
        },
      ],
    });
  });

  it("names people whose accounts were deleted", async () => {
    const { client } = makeClient([
      { ...bookingRow, customer_id: null, barber_id: null, barbers: null },
    ]);
    const [booking] = await createSupabaseBookingRepository(client).listMine("caller-id");
    expect(booking).toMatchObject({
      customerName: "Deleted client",
      barberName: "Former barber",
      barberId: "",
    });
  });
});
