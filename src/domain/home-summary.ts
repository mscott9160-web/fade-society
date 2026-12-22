import type { Booking } from "./models";

const UPCOMING = new Set(["pending", "confirmed"]);
// A barber the client actually sat with, so offering them again makes sense.
const VISITED = new Set(["completed", "confirmed"]);

function time(booking: Booking) {
  const value = Date.parse(booking.startsAt);
  return Number.isNaN(value) ? null : value;
}

/** The soonest pending or confirmed appointment that has not started yet. */
export function nextAppointment(bookings: Booking[], now = Date.now()): Booking | null {
  let next: Booking | null = null;
  for (const booking of bookings) {
    const startsAt = time(booking);
    if (startsAt === null || startsAt <= now || !UPCOMING.has(booking.status)) continue;
    if (!next || startsAt < (time(next) ?? Infinity)) next = booking;
  }
  return next;
}

/**
 * The barber from the client's most recent past visit, to offer "Book again". Nothing when
 * that barber is no longer listed, or already has the client's next appointment.
 */
export function bookAgainBooking(
  bookings: Booking[],
  listedBarberIds: ReadonlySet<string>,
  now = Date.now(),
): Booking | null {
  const upcoming = nextAppointment(bookings, now);
  let latest: Booking | null = null;
  for (const booking of bookings) {
    const startsAt = time(booking);
    if (startsAt === null || startsAt > now || !VISITED.has(booking.status)) continue;
    if (!latest || startsAt > (time(latest) ?? -Infinity)) latest = booking;
  }
  if (!latest || !listedBarberIds.has(latest.barberId)) return null;
  if (upcoming?.barberId === latest.barberId) return null;
  return latest;
}
