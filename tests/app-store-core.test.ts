import { describe, expect, it } from "vitest";
import {
  addBooking,
  isSlotTaken,
  restoreBooking,
  seedBookings,
  updateBookingStatus,
  updateBookingTime,
  validatePersistedState,
} from "../src/state/app-store-core";

const now = new Date("2026-08-18T12:00:00.000Z");
const slotA = "2026-08-19T09:00:00.000Z";
const slotB = "2026-08-19T11:00:00.000Z";

function request(startsAt: string, barberId = "marcus-j") {
  return {
    serviceId: "skin-fade",
    serviceName: "Skin fade",
    barberId,
    barberName: "Marcus J.",
    studioId: "northline-studio",
    studioName: "Northline Studio",
    startsAt,
    price: 40,
  };
}

describe("booking store core", () => {
  it("adds a pending booking with a generated id", () => {
    const [booking] = addBooking(seedBookings, request(slotA), now).slice(-1);
    expect(booking.id).toMatch(/^booking-/);
    expect(booking.status).toBe("pending");
  });

  it("gives bookings created in the same millisecond different ids", () => {
    const bookings = addBooking(addBooking([], request(slotA), now), request(slotB), now);
    expect(bookings[0].id).not.toBe(bookings[1].id);
    expect(bookings[0].confirmationCode).not.toBe(bookings[1].confirmationCode);
  });

  it("updates time and status without mutating the original list", () => {
    const original = addBooking([], request(slotA), now);
    const updatedTime = updateBookingTime(original, original[0].id, slotB, now);
    const cancelled = updateBookingStatus(updatedTime, original[0].id, "cancelled");
    expect(original[0].startsAt).toBe(slotA);
    expect(cancelled[0].startsAt).toBe(slotB);
    expect(cancelled[0].status).toBe("cancelled");
  });

  it("starts with a demo booking in the future", () => {
    expect(new Date(seedBookings[0].startsAt).getTime()).toBeGreaterThan(Date.now());
  });

  describe("double booking", () => {
    it("rejects a new booking in a taken slot, for that barber only", () => {
      const bookings = addBooking([], request(slotA), now);
      expect(() => addBooking(bookings, request(slotA), now)).toThrow(/not available/);
      expect(addBooking(bookings, request(slotA, "andre-m"), now)).toHaveLength(2);
    });

    it("rejects rescheduling onto a taken slot but allows keeping the same time", () => {
      const bookings = addBooking(addBooking([], request(slotA), now), request(slotB), now);
      expect(() => updateBookingTime(bookings, bookings[0].id, slotB, now)).toThrow(
        /not available/,
      );
      expect(updateBookingTime(bookings, bookings[0].id, slotA, now)[0].startsAt).toBe(slotA);
    });

    it("rejects restoring a booking whose slot was taken meanwhile", () => {
      const first = addBooking([], request(slotA), now);
      const cancelled = updateBookingStatus(first, first[0].id, "cancelled");
      const rebooked = addBooking(cancelled, request(slotA), now);
      expect(() => restoreBooking(rebooked, first[0].id, now)).toThrow(/not available/);
    });

    it("frees the slot when a booking is cancelled or declined", () => {
      const bookings = addBooking([], request(slotA), now);
      expect(isSlotTaken(bookings, "marcus-j", slotA)).toBe(true);
      for (const status of ["cancelled", "declined"] as const) {
        const released = updateBookingStatus(bookings, bookings[0].id, status);
        expect(isSlotTaken(released, "marcus-j", slotA)).toBe(false);
      }
    });

    it("keeps the slot closed when the barber declines and closes the time", () => {
      const bookings = addBooking([], request(slotA), now);
      const closed = updateBookingStatus(bookings, bookings[0].id, "declined", true);
      expect(closed[0].status).toBe("declined");
      expect(isSlotTaken(closed, "marcus-j", slotA)).toBe(true);
    });
  });

  it("rejects past and invalid times everywhere", () => {
    const past = "2026-08-18T11:00:00.000Z";
    const bookings = addBooking([], request(slotA), now);
    expect(() => addBooking([], request(past), now)).toThrow(/future/);
    expect(() => updateBookingTime(bookings, bookings[0].id, past, now)).toThrow(/future/);
    expect(() => updateBookingTime(bookings, bookings[0].id, "garbage", now)).toThrow(/future/);
    const cancelled = updateBookingStatus(bookings, bookings[0].id, "cancelled");
    expect(() =>
      restoreBooking(cancelled, bookings[0].id, new Date("2026-08-20T00:00:00.000Z")),
    ).toThrow(/future/);
  });

  it("restores a cancelled booking as pending, never confirmed", () => {
    const bookings = addBooking([], request(slotA), now);
    const cancelled = updateBookingStatus(bookings, bookings[0].id, "cancelled");
    expect(restoreBooking(cancelled, bookings[0].id, now)[0].status).toBe("pending");
    expect(updateBookingStatus(cancelled, bookings[0].id, "confirmed")[0].status).toBe("cancelled");
  });

  it("only reschedules pending or confirmed bookings", () => {
    const bookings = addBooking([], request(slotA), now);
    const cancelled = updateBookingStatus(bookings, bookings[0].id, "cancelled");
    expect(() => updateBookingTime(cancelled, bookings[0].id, slotB, now)).toThrow(
      /pending or confirmed/,
    );
  });

  it("rejects malformed persisted state", () => {
    expect(validatePersistedState({ version: 1, role: "not-a-role", bookings: [] })).toBeNull();
    expect(validatePersistedState({ version: 1, role: "customer", bookings: [{}] })).toEqual({
      version: 1,
      role: "customer",
      bookings: [],
      messages: [],
      preferences: { darkMode: false, largeText: false, accessibilityHints: true },
    });
  });

  it("persists a no-show booking status", () => {
    const booking = { ...seedBookings[0], status: "no_show" };
    const state = validatePersistedState({ version: 1, role: "customer", bookings: [booking] });
    expect(state?.bookings[0].status).toBe("no_show");
  });
});
