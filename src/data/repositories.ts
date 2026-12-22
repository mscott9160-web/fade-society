import type {
  AvailabilitySlot,
  Barber,
  Booking,
  Message,
  ProviderAvailabilitySlot,
  Role,
  Service,
  Studio,
  User,
  WeeklyHours,
  WeeklySchedule,
} from "@/domain/models";

export type AuthCredentials = {
  email: string;
  password: string;
  displayName?: string;
};

export type AuthStateListener = (user: User | null, error?: Error) => void;

export type AuthResult = {
  user: User | null;
  requiresEmailConfirmation: boolean;
};

export type CreateBookingInput = {
  serviceId: string;
  barberId: string;
  startsAt: string;
};

export type BookingRepository = {
  listMine: (userId: string) => Promise<Booking[]>;
  listForProvider: (userId: string) => Promise<Booking[]>;
  getById?: (userId: string, bookingId: string) => Promise<Booking>;
  getForProvider?: (userId: string, bookingId: string) => Promise<Booking>;
  create: (userId: string, input: CreateBookingInput, idempotencyKey: string) => Promise<Booking>;
  updateStatus: (
    userId: string,
    bookingId: string,
    status: "confirmed" | "declined" | "completed" | "no_show",
    /** Only used when declining: leaves the time open for other clients. */
    keepTimeOpen?: boolean,
  ) => Promise<Booking>;
  reschedule: (userId: string, bookingId: string, startsAt: string) => Promise<Booking>;
  cancel: (userId: string, bookingId: string) => Promise<Booking>;
};

export type CatalogRepository = {
  listStudios: () => Promise<Studio[]>;
  listBarbers: (studioId?: string) => Promise<Barber[]>;
  /** The active barber with this booking link name, if any. */
  findBarberByHandle: (handle: string) => Promise<Barber | undefined>;
  /** Changes the signed-in barber's booking link name and returns the saved one. */
  setMyBookingHandle: (handle: string) => Promise<string>;
  listServices: (barberId: string) => Promise<Service[]>;
  listAvailability: (barberId: string, from: string, to: string) => Promise<AvailabilitySlot[]>;
};

export type AvailabilityRepository = {
  listProviderSlots: (
    userId: string,
    barberId: string,
    from: string,
    to: string,
  ) => Promise<ProviderAvailabilitySlot[]>;
  addProviderSlot: (
    userId: string,
    barberId: string,
    startsAt: string,
    endsAt: string,
  ) => Promise<ProviderAvailabilitySlot>;
  removeProviderSlot: (userId: string, slotId: string) => Promise<ProviderAvailabilitySlot>;
  reopenProviderSlot: (userId: string, slotId: string) => Promise<ProviderAvailabilitySlot>;
};

export type ScheduleRepository = {
  /**
   * Start times a client can book for one service over the next 14 days: weekly hours plus
   * one-off times. ignoreBookingId lets a client moving their own appointment see the times
   * around it.
   */
  listOpenTimes: (
    barberId: string,
    serviceId: string,
    ignoreBookingId?: string,
  ) => Promise<string[]>;
  getWeeklySchedule: (barberId: string) => Promise<WeeklySchedule>;
  setWeeklyHours: (
    barberId: string,
    hours: WeeklyHours[],
    bufferMinutes: number,
  ) => Promise<WeeklySchedule>;
  setDayOff: (barberId: string, day: string, off: boolean) => Promise<WeeklySchedule>;
};

export type MessageRepository = {
  listThreads: (userId: string) => Promise<Message[]>;
  /** Every message in one conversation, oldest first. */
  listConversation: (userId: string, conversationId: string) => Promise<Message[]>;
  send: (
    userId: string,
    conversationId: string,
    body: string,
    idempotencyKey: string,
  ) => Promise<Message>;
  markRead: (userId: string, conversationId: string) => Promise<void>;
};

export type PasswordResetInput = { email: string; code: string; newPassword: string };

/** The reset code worked, so the person is signed in, but the new password was refused. */
export class PasswordNotChangedError extends Error {
  readonly passwordNotChanged = true;
  constructor(reason: string) {
    super(reason);
    this.name = "PasswordNotChangedError";
  }
}

export type SessionRepository = {
  getCurrentUser: () => Promise<User | null>;
  subscribeToAuthState: (listener: AuthStateListener) => () => void;
  signIn: (credentials: AuthCredentials) => Promise<AuthResult>;
  signUp: (credentials: AuthCredentials) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  /** Emails a 6-digit reset code. Says nothing about whether the account exists. */
  requestPasswordReset: (email: string) => Promise<void>;
  /** Checks the emailed code, which signs the person in, then sets their new password. */
  resetPassword: (input: PasswordResetInput) => Promise<void>;
  /**
   * Deletes the signed-in account and its personal data, then signs out on this device.
   * Refuses with a readable message when a barber has upcoming appointments or a shop
   * would be left without an owner.
   */
  deleteAccount: () => Promise<void>;
  updateRoleForDemo: (role: Role) => Promise<User>;
};
