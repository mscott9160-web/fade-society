export type Role = "customer" | "barber" | "owner" | "admin";
export type BookingStatus =
  "pending" | "confirmed" | "declined" | "failed" | "cancelled" | "completed" | "no_show";

export type User = {
  id: string;
  displayName: string;
  role: Role;
};

export type Studio = {
  id: string;
  name: string;
  address: string;
  /** Empty when not known. */
  distance: string;
  /** Such as "America/Chicago". Missing means use the device's time zone. */
  timeZone?: string;
  rating: number;
};

export type Barber = {
  id: string;
  name: string;
  studioId: string;
  specialty: string;
  rating: number;
  /** How many reviews the rating comes from; absent for demo barbers. */
  reviewCount?: number;
  /** The barber's booking link name, as in /b/<handle>. */
  handle?: string;
  /** Web address of the barber's profile photo, if they added one. */
  photoUrl?: string;
};

export type Service = {
  id: string;
  name: string;
  durationMinutes: number;
  price: number;
};

export type AvailabilitySlot = {
  id: string;
  barberId: string;
  startsAt: string;
  available: boolean;
};

export type ProviderAvailabilitySlot = AvailabilitySlot & {
  endsAt: string;
  booked: boolean;
};

/** One stretch of working time on a weekday. weekday: 0 = Sunday. Times are "HH:MM" shop time. */
export type WeeklyHours = { weekday: number; startsAt: string; endsAt: string };

export type WeeklySchedule = {
  /** The shop's time zone, or undefined when it has not been set yet. */
  timeZone?: string;
  /** Minutes kept free between appointments. */
  bufferMinutes: number;
  hours: WeeklyHours[];
  /** Upcoming days off, as "YYYY-MM-DD" shop dates. */
  daysOff: string[];
};

export type Booking = {
  id: string;
  customerName?: string;
  serviceId: string;
  serviceName: string;
  barberId: string;
  barberName: string;
  studioId: string;
  studioName: string;
  timeZone?: string;
  startsAt: string;
  confirmationCode: string;
  status: BookingStatus;
  price: number;
  cancellationPolicy: string;
  /** Demo mode only: the barber declined the request and closed the time. */
  timeClosed?: boolean;
};

export type Message = {
  id: string;
  conversationId: string;
  bookingId?: string;
  participantId: string;
  participantName: string;
  body: string;
  sentAt: string;
  unread: boolean;
  /** True when the signed-in person wrote it; unknown for older saved data. */
  fromMe?: boolean;
  /** Stands in for a conversation that has no messages yet; never shown as a message. */
  placeholder?: boolean;
};

export type PersistedState = {
  version: 1;
  role: Role;
  bookings: Booking[];
  messages: Message[];
  preferences: UserPreferences;
};

export type UserPreferences = {
  darkMode: boolean;
  largeText: boolean;
  accessibilityHints: boolean;
};
