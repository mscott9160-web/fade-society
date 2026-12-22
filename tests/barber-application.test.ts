import { describe, expect, it, vi } from "vitest";
import { parsePrice, parseServiceRows } from "../src/domain/barber-application";

vi.mock("@/data/supabase-client", () => ({ getSupabaseClient: () => null }));
const { createSupabaseApplicationRepository } =
  await import("../src/data/supabase-application-repository");

describe("application form", () => {
  it("reads prices with or without a dollar sign or cents", () => {
    expect(parsePrice("35")).toBe(3500);
    expect(parsePrice("$35.5")).toBe(3550);
    expect(parsePrice("1,000")).toBe(100000);
    expect(parsePrice("free")).toBeNull();
    expect(parsePrice("-5")).toBeNull();
  });

  it("turns rows into services, skipping empty rows", () => {
    expect(
      parseServiceRows([
        { name: " Skin fade ", minutes: "45", price: "$40" },
        { name: "", minutes: "", price: "" },
      ]),
    ).toEqual({ services: [{ name: "Skin fade", minutes: 45, price_cents: 4000 }] });
  });

  it("says what to fix", () => {
    expect(parseServiceRows([{ name: "", minutes: "", price: "" }])).toEqual({
      error: "Add at least one service.",
    });
    expect(parseServiceRows([{ name: "Fade", minutes: "2", price: "30" }])).toEqual({
      error: 'Enter how many minutes "Fade" takes (5 to 480).',
    });
    expect(parseServiceRows([{ name: "Fade", minutes: "30", price: "abc" }])).toEqual({
      error: 'Enter a price for "Fade", such as 35 or 35.50.',
    });
    const nine = Array.from({ length: 9 }, () => ({ name: "Cut", minutes: "30", price: "20" }));
    expect(parseServiceRows(nine)).toEqual({
      error: "List up to 8 services. You can add more later.",
    });
  });
});

describe("application repository", () => {
  it("sends the application, with empty optional fields as null", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    await createSupabaseApplicationRepository({ rpc }).submitApplication({
      shopName: " Crown ",
      shopAddress: "1 Main St, Austin",
      timeZone: "America/Chicago",
      phone: "512 555 0100",
      specialty: " ",
      services: [{ name: "Fade", minutes: 30, price_cents: 3000 }],
    });
    expect(rpc).toHaveBeenCalledWith("submit_barber_application", {
      p_shop_name: "Crown",
      p_shop_address: "1 Main St, Austin",
      p_time_zone: "America/Chicago",
      p_phone: "512 555 0100",
      p_services: [{ name: "Fade", minutes: 30, price_cents: 3000 }],
      p_specialty: null,
      p_portfolio_url: null,
      p_note: null,
    });
  });

  it("reads the application, or null when there is none", async () => {
    const none = { rpc: vi.fn(async () => ({ data: [], error: null })) };
    expect(await createSupabaseApplicationRepository(none).getMyApplication()).toBeNull();
    const one = {
      rpc: vi.fn(async () => ({
        data: [
          {
            status: "declined",
            shop_name: "Crown",
            shop_address: "1 Main St",
            time_zone: "America/Chicago",
            specialty: null,
            phone: "5125550100",
            portfolio_url: null,
            note: null,
            services: [{ name: "Fade", minutes: 30, price_cents: 3000 }],
            decline_reason: "We could not reach you by phone.",
            submitted_at: "2027-01-01T00:00:00Z",
          },
        ],
        error: null,
      })),
    };
    expect(await createSupabaseApplicationRepository(one).getMyApplication()).toMatchObject({
      status: "declined",
      shopName: "Crown",
      declineReason: "We could not reach you by phone.",
      specialty: undefined,
    });
  });
});
