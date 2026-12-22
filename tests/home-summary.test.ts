import { describe, expect, it } from "vitest";
import { bookAgainBooking, nextAppointment } from "../src/domain/home-summary";
import type { Booking, BookingStatus } from "../src/domain/models";

const NOW = Date.parse("2027-03-10T12:00:00Z");
const day = 86400000;

function booking(id: string, offsetDays: number, status: BookingStatus, barberId = "marcus") {
  return {
    id,
    serviceId: "fade",
    serviceName: "Skin fade",
    barberId,
    barberName: barberId,
    studioId: "north",
    studioName: "Northline",
    startsAt: new Date(NOW + offsetDays * day).toISOString(),
    confirmationCode: "FS-1",
    status,
    price: 40,
    cancellationPolicy: "",
  } satisfies Booking;
}

describe("next appointment", () => {
  it("is the soonest pending or confirmed one still ahead", () => {
    const bookings = [
      booking("later", 9, "confirmed"),
      booking("soon", 2, "pending"),
      booking("cancelled", 1, "cancelled"),
      booking("past", -1, "confirmed"),
    ];
    expect(nextAppointment(bookings, NOW)?.id).toBe("soon");
  });

  it("is nothing when nothing is ahead", () => {
    expect(nextAppointment([booking("past", -3, "completed")], NOW)).toBeNull();
    expect(nextAppointment([], NOW)).toBeNull();
  });
});

describe("book again", () => {
  const listed = new Set(["marcus", "andre"]);

  it("offers the barber from the most recent visit", () => {
    const bookings = [
      booking("old", -40, "completed", "andre"),
      booking("recent", -10, "completed", "marcus"),
      booking("missed", -5, "no_show", "andre"),
    ];
    expect(bookAgainBooking(bookings, listed, NOW)?.barberId).toBe("marcus");
  });

  it("stays quiet when that barber is gone or already booked next", () => {
    expect(bookAgainBooking([booking("v", -10, "completed", "gone")], listed, NOW)).toBeNull();
    expect(
      bookAgainBooking(
        [booking("v", -10, "completed", "marcus"), booking("n", 4, "pending", "marcus")],
        listed,
        NOW,
      ),
    ).toBeNull();
  });

  it("still offers when the next appointment is with someone else", () => {
    const bookings = [
      booking("v", -10, "completed", "marcus"),
      booking("n", 4, "pending", "andre"),
    ];
    expect(bookAgainBooking(bookings, listed, NOW)?.barberId).toBe("marcus");
  });
});
