import type {
  Booking,
  BookingStatus,
  Message,
  PersistedState,
  Role,
  UserPreferences,
} from "@/domain/models";
import { CANCELLATION_POLICY } from "../domain/cancellation";

function seedStartsAt() {
  const date = new Date();
  date.setDate(date.getDate() + 3);
  date.setHours(10, 30, 0, 0);
  return date.toISOString();
}

export const seedBookings: Booking[] = [
  {
    id: "seed-1",
    customerName: "Jordan Lee",
    serviceId: "classic-taper",
    serviceName: "Classic taper",
    barberId: "marcus-j",
    barberName: "Marcus J.",
    studioId: "northline-studio",
    studioName: "Northline Studio",
    startsAt: seedStartsAt(),
    confirmationCode: "FS-DEMO01",
    status: "confirmed",
    price: 28,
    cancellationPolicy: CANCELLATION_POLICY,
  },
];

export const seedMessages: Message[] = [
  {
    id: "message-1",
    conversationId: "conversation-1",
    participantId: "marcus-j",
    participantName: "Marcus J.",
    body: "Your appointment request is ready to review.",
    sentAt: "2026-08-16T14:00:00.000Z",
    unread: true,
  },
];

export const defaultPreferences: UserPreferences = {
  darkMode: false,
  largeText: false,
  accessibilityHints: true,
};

export function isRole(value: unknown): value is Role {
  return value === "customer" || value === "barber" || value === "owner" || value === "admin";
}

export function isBookingStatus(value: unknown): value is BookingStatus {
  return (
    value === "pending" ||
    value === "confirmed" ||
    value === "declined" ||
    value === "failed" ||
    value === "cancelled" ||
    value === "completed" ||
    value === "no_show"
  );
}

export function validatePersistedState(value: unknown): PersistedState | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<PersistedState>;
  if (candidate.version !== 1 || !isRole(candidate.role) || !Array.isArray(candidate.bookings))
    return null;
  const bookings = candidate.bookings.filter(
    (booking): booking is Booking =>
      Boolean(booking) &&
      typeof booking === "object" &&
      typeof booking.id === "string" &&
      typeof booking.serviceId === "string" &&
      typeof booking.serviceName === "string" &&
      typeof booking.barberId === "string" &&
      typeof booking.barberName === "string" &&
      typeof booking.studioId === "string" &&
      typeof booking.studioName === "string" &&
      typeof booking.startsAt === "string" &&
      typeof booking.confirmationCode === "string" &&
      isBookingStatus(booking.status) &&
      typeof booking.price === "number" &&
      Number.isFinite(booking.price) &&
      typeof booking.cancellationPolicy === "string",
  );
  const messages = (candidate.messages || []).filter(
    (message): message is Message =>
      Boolean(message) &&
      typeof message === "object" &&
      typeof message.id === "string" &&
      typeof message.conversationId === "string" &&
      typeof message.participantId === "string" &&
      typeof message.participantName === "string" &&
      typeof message.body === "string" &&
      typeof message.sentAt === "string" &&
      typeof message.unread === "boolean",
  );
  const preferences =
    candidate.preferences && typeof candidate.preferences === "object"
      ? { ...defaultPreferences, ...(candidate.preferences as Partial<UserPreferences>) }
      : defaultPreferences;
  return { version: 1, role: candidate.role, bookings, messages, preferences };
}

export function appendMessage(
  messages: Message[],
  message: Omit<Message, "id" | "sentAt" | "unread">,
): Message[] {
  return addSentMessage(messages, {
    ...message,
    id: `message-${Date.now()}`,
    sentAt: new Date().toISOString(),
    unread: false,
    fromMe: true,
  });
}

/** Adds a message the signed-in person just sent, dropping the "no messages yet" stand-in. */
export function addSentMessage(messages: Message[], sent: Message): Message[] {
  return [
    ...messages.filter(
      (message) =>
        message.id !== sent.id &&
        !(message.placeholder && message.conversationId === sent.conversationId),
    ),
    { ...sent, fromMe: true },
  ];
}

/**
 * Swaps one conversation's messages for the full history just loaded.
 * An empty history keeps what is there, so the inbox entry and its stand-in stay.
 */
export function replaceConversation(
  messages: Message[],
  conversationId: string,
  loaded: Message[],
): Message[] {
  if (loaded.length === 0) return messages;
  return [...messages.filter((message) => message.conversationId !== conversationId), ...loaded];
}

export function markMessagesRead(messages: Message[], conversationId: string): Message[] {
  return messages.map((message) =>
    message.conversationId === conversationId ? { ...message, unread: false } : message,
  );
}

export function isSlotTaken(
  bookings: Booking[],
  barberId: string,
  startsAt: string,
  exceptId?: string,
): boolean {
  const time = new Date(startsAt).getTime();
  return bookings.some(
    (booking) =>
      booking.id !== exceptId &&
      booking.barberId === barberId &&
      (booking.status === "pending" ||
        booking.status === "confirmed" ||
        (booking.status === "declined" && booking.timeClosed === true)) &&
      new Date(booking.startsAt).getTime() === time,
  );
}

function assertSlotOpen(
  bookings: Booking[],
  barberId: string,
  startsAt: string,
  now: Date,
  exceptId?: string,
) {
  // Negated so an unparseable date (NaN) is rejected too.
  if (!(new Date(startsAt).getTime() > now.getTime()))
    throw new Error("Choose an appointment time in the future.");
  if (isSlotTaken(bookings, barberId, startsAt, exceptId))
    throw new Error("That time is not available. Please choose another time.");
}

export function addBooking(
  bookings: Booking[],
  booking: Omit<Booking, "id" | "status" | "confirmationCode" | "cancellationPolicy"> &
    Partial<Pick<Booking, "cancellationPolicy">>,
  now = new Date(),
): Booking[] {
  assertSlotOpen(bookings, booking.barberId, booking.startsAt, now);
  const suffix = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  return [
    ...bookings,
    {
      ...booking,
      id: `booking-${Date.now()}-${suffix}`,
      confirmationCode: `FS-${suffix.toUpperCase()}`,
      status: "pending",
      cancellationPolicy: booking.cancellationPolicy || CANCELLATION_POLICY,
    },
  ];
}

export function updateBookingStatus(
  bookings: Booking[],
  id: string,
  status: BookingStatus,
  closeTime = false,
): Booking[] {
  return bookings.map((booking) => {
    if (booking.id !== id) return booking;
    const allowed =
      (booking.status === "pending" &&
        ["confirmed", "cancelled", "declined", "failed"].includes(status)) ||
      (booking.status === "confirmed" && ["completed", "no_show", "cancelled"].includes(status));
    if (!allowed) return booking;
    return status === "declined" && closeTime
      ? { ...booking, status, timeClosed: true }
      : { ...booking, status };
  });
}

export function updateBookingTime(
  bookings: Booking[],
  id: string,
  startsAt: string,
  now = new Date(),
): Booking[] {
  return bookings.map((booking) => {
    if (booking.id !== id) return booking;
    if (booking.status !== "pending" && booking.status !== "confirmed")
      throw new Error("Only pending or confirmed bookings can be rescheduled.");
    assertSlotOpen(bookings, booking.barberId, startsAt, now, id);
    return { ...booking, startsAt };
  });
}

// Restoring is a new request: the studio has to confirm it again.
export function restoreBooking(bookings: Booking[], id: string, now = new Date()): Booking[] {
  return bookings.map((booking) => {
    if (booking.id !== id || booking.status !== "cancelled") return booking;
    assertSlotOpen(bookings, booking.barberId, booking.startsAt, now, id);
    return { ...booking, status: "pending" };
  });
}
