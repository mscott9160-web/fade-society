import { describe, expect, it, vi } from "vitest";
import {
  nextOpenLabel,
  searchBarbers,
  type BarberSearchDetails,
} from "../src/domain/barber-search";
import type { Barber, Studio } from "../src/domain/models";

vi.mock("@/data/supabase-client", () => ({ getSupabaseClient: () => null }));
const { createSupabaseSearchRepository } = await import("../src/data/supabase-search-repository");

const now = new Date("2027-03-01T12:00:00Z");
const studios: Studio[] = [
  {
    id: "s1",
    name: "Northline Studio",
    address: "214 Main Street, Austin",
    distance: "",
    rating: 0,
  },
  { id: "s2", name: "Crown & Co.", address: "41 Market Street, Dallas", distance: "", rating: 0 },
];
const barbers: Barber[] = [
  {
    id: "a",
    name: "José Ruiz",
    studioId: "s1",
    specialty: "Skin fades",
    rating: 4.8,
    reviewCount: 20,
  },
  {
    id: "b",
    name: "Andre M.",
    studioId: "s2",
    specialty: "Beard sculpting",
    rating: 3.9,
    reviewCount: 5,
  },
  { id: "c", name: "Kai T.", studioId: "s2", specialty: "", rating: 0, reviewCount: 0 },
];
const details: BarberSearchDetails[] = [
  { barberId: "a", nextOpenAt: "2027-03-05T15:00:00Z", serviceNames: ["Skin fade"] },
  {
    barberId: "b",
    nextOpenAt: "2027-03-01T16:00:00Z",
    serviceNames: ["Beard trim", "Hot towel shave"],
  },
  { barberId: "c", serviceNames: ["Kids cut"] },
];
const ids = (query: string, extra: object = {}) =>
  searchBarbers(barbers, studios, details, { query, sort: "soonest", ...extra }, now).map(
    (result) => result.barber.id,
  );

describe("searching barbers", () => {
  it("lists everyone, soonest open first and those with no open time last", () => {
    expect(ids("")).toEqual(["b", "a", "c"]);
  });

  it("matches name, style, shop, area and services, ignoring case and accents", () => {
    expect(ids("jose")).toEqual(["a"]);
    expect(ids("BEARD")).toEqual(["b"]);
    expect(ids("crown")).toEqual(["b", "c"]);
    expect(ids("dallas")).toEqual(["b", "c"]);
    expect(ids("towel")).toEqual(["b"]);
    expect(ids("kids")).toEqual(["c"]);
  });

  it("needs every word to match", () => {
    expect(ids("fade austin")).toEqual(["a"]);
    expect(ids("fade dallas")).toEqual([]);
  });

  it("filters by an open time within the days asked and by rating", () => {
    expect(ids("", { openWithinDays: 2 })).toEqual(["b"]);
    expect(ids("", { openWithinDays: 7 })).toEqual(["b", "a"]);
    expect(ids("", { minRating: 4 })).toEqual(["a"]);
  });

  it("sorts top rated first, ties by more reviews", () => {
    expect(ids("", { sort: "rating" })).toEqual(["a", "b", "c"]);
  });

  it("works without open times, as in demo data that has none", () => {
    expect(
      searchBarbers(barbers, studios, [], { query: "", sort: "soonest" }, now).map(
        (result) => result.barber.id,
      ),
    ).toEqual(["a", "b", "c"]);
  });
});

describe("next open label", () => {
  it("says when there is no open time", () => {
    expect(nextOpenLabel(undefined)).toBe("No open times in the next 2 weeks");
  });
  it("shows the day and time in the shop's time zone", () => {
    const label = nextOpenLabel("2027-03-05T15:00:00Z", "America/Chicago");
    expect(label).toMatch(/^Next open: /);
    expect(label).toMatch(/9:00/);
  });
});

describe("search repository", () => {
  it("maps rows and passes on errors", async () => {
    const ok = {
      rpc: vi.fn(async () => ({
        data: [{ barber_id: "a", next_open_at: null, service_names: null }],
        error: null,
      })),
    };
    expect(await createSupabaseSearchRepository(ok).listSearchDetails()).toEqual([
      { barberId: "a", nextOpenAt: undefined, serviceNames: [] },
    ]);
    const bad = {
      rpc: vi.fn(async () => ({ data: null, error: { message: "Authentication required" } })),
    };
    await expect(createSupabaseSearchRepository(bad).listSearchDetails()).rejects.toThrow(
      "Authentication required",
    );
  });
});
