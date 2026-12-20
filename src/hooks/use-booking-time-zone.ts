import type { Booking } from "@/domain/models";
import { useAppStore } from "@/state/app-store";

/** Finds the shop's time zone for a booking. Provider bookings do not carry it, so look up the shop. */
export function useBookingTimeZone() {
  const { studios } = useAppStore();
  return (booking: Booking) =>
    booking.timeZone ?? studios.find((studio) => studio.id === booking.studioId)?.timeZone;
}
