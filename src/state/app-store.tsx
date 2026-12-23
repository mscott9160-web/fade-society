import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { linkThisPhone, unlinkThisPhone } from "@/notifications/phone-reminders";
import type {
  Barber,
  Booking,
  BookingStatus,
  Message,
  PersistedState,
  ProviderAvailabilitySlot,
  Role,
  Service,
  Studio,
  User,
  WeeklyHours,
  WeeklySchedule,
  UserPreferences,
} from "@/domain/models";
import {
  PasswordNotChangedError,
  type AuthCredentials,
  type AuthResult,
  type CreateBookingInput,
  type PasswordResetInput,
} from "@/data/repositories";
import {
  addBooking,
  addSentMessage,
  appendMessage,
  defaultPreferences,
  markMessagesRead,
  replaceConversation,
  restoreBooking,
  seedBookings,
  seedMessages,
  updateBookingStatus,
  updateBookingTime,
  validatePersistedState,
} from "./app-store-core";
import { CANCELLATION_POLICY } from "@/domain/cancellation";
import { barbers as localBarbers, services as localServices } from "@/domain/catalog";
import { createSupabasePhotoRepository } from "@/data/supabase-photo-repository";
import { getDataMode } from "@/data/supabase-client";
import { isSessionEnded } from "@/data/supabase-session-repository";
import { createSupabaseRepositories } from "@/data/repository-factory";
import { getErrorMessage } from "@/domain/error";

type AppStore = {
  role: Role;
  currentUser: User | null;
  setRole: (role: Role) => void;
  bookings: Booking[];
  messages: Message[];
  preferences: UserPreferences;
  hydrated: boolean;
  studios: Studio[];
  barbers: Barber[];
  catalogLoading: boolean;
  catalogError: string | null;
  bookingLoading: boolean;
  bookingError: string | null;
  authBootstrapState: "loading" | "authenticated" | "unauthenticated" | "error";
  authError: string | null;
  /** Why the person was signed out, shown on the sign-in screen. */
  authNotice: string | null;
  persistenceError: string | null;
  addBooking: (
    booking: Omit<Booking, "id" | "status" | "confirmationCode" | "cancellationPolicy">,
  ) => string;
  createBooking: (input: CreateBookingInput, idempotencyKey: string) => Promise<Booking>;
  getBooking: (id: string) => Promise<Booking>;
  listServices: (barberId: string) => Promise<Service[]>;
  /** Start times a client can book for one service. See ScheduleRepository.listOpenTimes. */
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
  /** The id of the active barber with this booking link name, if any. */
  findBarberIdByHandle: (handle: string) => Promise<string | undefined>;
  /** Changes the signed-in barber's booking link name. */
  setMyBookingHandle: (handle: string) => Promise<string>;
  listProviderSlots: (
    barberId: string,
    from: string,
    to: string,
  ) => Promise<ProviderAvailabilitySlot[]>;
  addProviderSlot: (
    barberId: string,
    startsAt: string,
    endsAt: string,
  ) => Promise<ProviderAvailabilitySlot>;
  removeProviderSlot: (slotId: string) => Promise<ProviderAvailabilitySlot>;
  reopenProviderSlot: (slotId: string) => Promise<ProviderAvailabilitySlot>;
  refreshCatalog: () => Promise<void>;
  refreshBookings: () => Promise<void>;
  rescheduleBooking: (id: string, startsAt: string) => Promise<void>;
  cancelBooking: (id: string) => Promise<void>;
  restoreBooking: (id: string) => void;
  completeBooking: (id: string) => void;
  updateBookingStatus: (
    id: string,
    status: "confirmed" | "declined" | "completed" | "no_show",
    keepTimeOpen?: boolean,
  ) => Promise<void>;
  resetDemoData: () => void;
  messageLoading: boolean;
  messageError: string | null;
  refreshMessages: () => Promise<void>;
  sendMessage: (
    message: Omit<Message, "id" | "sentAt" | "unread">,
    idempotencyKey?: string,
  ) => Promise<void>;
  markMessagesRead: (conversationId: string) => Promise<void>;
  loadConversation: (conversationId: string) => Promise<void>;
  clearPersistenceError: () => void;
  updatePreferences: (changes: Partial<UserPreferences>) => void;
  signIn: (credentials: AuthCredentials) => Promise<AuthResult>;
  signUp: (credentials: AuthCredentials) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  /** Deletes the signed-in account for good, then signs out. See SessionRepository.deleteAccount. */
  deleteAccount: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resetPassword: (input: PasswordResetInput) => Promise<void>;
  retryAuthBootstrap: () => Promise<void>;
};

const STORAGE_KEY = "fade-society-demo-state-v1";
const AppStoreContext = createContext<AppStore | null>(null);

function readState(): Promise<string | null> {
  return AsyncStorage.getItem(STORAGE_KEY);
}

function writeState(state: PersistedState): Promise<void> {
  return AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [role, setRole] = useState<Role>("customer");
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [bookings, setBookings] = useState<Booking[]>(() =>
    getDataMode() === "local" ? seedBookings : [],
  );
  const [messages, setMessages] = useState<Message[]>(() =>
    getDataMode() === "local" ? seedMessages : [],
  );
  const [preferences, setPreferences] = useState<UserPreferences>(defaultPreferences);
  const [hydrated, setHydrated] = useState(false);
  const [studios, setStudios] = useState<Studio[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(() => getDataMode() === "supabase");
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [bookingLoading, setBookingLoading] = useState(() => getDataMode() === "supabase");
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [messageLoading, setMessageLoading] = useState(() => getDataMode() === "supabase");
  const [messageError, setMessageError] = useState<string | null>(null);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const [authBootstrapState, setAuthBootstrapState] = useState<AppStore["authBootstrapState"]>(
    () => (getDataMode() === "local" ? "unauthenticated" : "loading"),
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const authRequestVersion = useRef(0);
  const authenticatedUserId = useRef<string | null>(null);

  // Keep this phone linked for reminders after each sign-in, without asking for permission:
  // the Settings switch and the booking confirmation are where people choose to turn them on.
  const signedInUserId = currentUser?.id;
  useEffect(() => {
    if (getDataMode() !== "supabase" || !signedInUserId) return;
    void linkThisPhone(createSupabaseRepositories().reminder, { ask: false }).catch(
      () => undefined,
    );
  }, [signedInUserId]);

  const refreshMessages = useCallback(async () => {
    if (getDataMode() !== "supabase" || !currentUser) return;
    setMessageLoading(true);
    setMessageError(null);
    try {
      const nextMessages = await createSupabaseRepositories().message.listThreads(currentUser.id);
      setMessages(nextMessages);
    } catch (error) {
      setMessageError(getErrorMessage(error));
      throw error;
    } finally {
      setMessageLoading(false);
    }
  }, [currentUser]);

  const refreshBookings = useCallback(async () => {
    if (getDataMode() !== "supabase" || !currentUser) return;
    setBookingLoading(true);
    setBookingError(null);
    try {
      const repository = createSupabaseRepositories().booking;
      const nextBookings =
        role === "customer"
          ? await repository.listMine(currentUser.id)
          : await repository.listForProvider(currentUser.id);
      setBookings(nextBookings);
    } catch (error) {
      setBookingError(getErrorMessage(error));
      throw error;
    } finally {
      setBookingLoading(false);
      setHydrated(true);
    }
  }, [currentUser, role]);

  useEffect(() => {
    let active = true;
    const dataMode = getDataMode();

    const loadPersistedState = async () => {
      try {
        const serialized = await readState();
        if (!serialized) return;
        const parsed = validatePersistedState(JSON.parse(serialized));
        if (!parsed) {
          if (active) setPersistenceError("Saved demo data was invalid and has been reset.");
          return;
        }
        if (!active) return;
        setRole(parsed.role);
        setBookings(parsed.bookings);
        setMessages(parsed.messages);
        setPreferences(parsed.preferences);
      } catch {
        if (active) setPersistenceError("Saved demo data could not be loaded.");
      } finally {
        if (active) setHydrated(true);
      }
    };

    if (dataMode === "local") void loadPersistedState();
    if (dataMode !== "supabase") {
      return () => {
        active = false;
      };
    }

    const repository = createSupabaseRepositories().session;
    const loadCurrentUser = async () => {
      const version = ++authRequestVersion.current;
      try {
        const user = await repository.getCurrentUser();
        if (!active || version !== authRequestVersion.current) return;
        setCurrentUser(user);
        if (user) setRole(user.role);
        setAuthBootstrapState(user ? "authenticated" : "unauthenticated");
      } catch (error) {
        if (!active) return;
        if (isSessionEnded(error)) {
          // Signing out locally may already have moved the app to the sign-in screen.
          setAuthNotice(error.message);
          if (version === authRequestVersion.current) {
            setCurrentUser(null);
            setAuthBootstrapState("unauthenticated");
          }
          return;
        }
        if (version === authRequestVersion.current) {
          setAuthError(getErrorMessage(error));
          setAuthBootstrapState("error");
        }
      }
    };
    void loadCurrentUser();
    let unsubscribe: () => void = () => undefined;
    try {
      unsubscribe = repository.subscribeToAuthState((user, error) => {
        if (!active) return;
        authRequestVersion.current += 1;
        if (error) {
          if (isSessionEnded(error)) {
            authenticatedUserId.current = null;
            setAuthNotice(error.message);
            setCurrentUser(null);
            setAuthBootstrapState("unauthenticated");
            return;
          }
          setAuthError(error.message);
          setAuthBootstrapState("error");
          return;
        }
        setCurrentUser(user);
        if (user) {
          if (authenticatedUserId.current !== null && authenticatedUserId.current !== user.id) {
            setBookings([]);
            setMessages([]);
            setPreferences(defaultPreferences);
            setBookingError(null);
            setPersistenceError(null);
            setHydrated(false);
          }
          authenticatedUserId.current = user.id;
          setAuthNotice(null);
          setRole(user.role);
          setAuthBootstrapState("authenticated");
        } else {
          authenticatedUserId.current = null;
          setRole("customer");
          setBookings([]);
          setMessages([]);
          setPreferences(defaultPreferences);
          setAuthBootstrapState("unauthenticated");
        }
      });
    } catch (error) {
      if (active) {
        void Promise.resolve().then(() => {
          if (!active) return;
          setAuthError(
            getErrorMessage(error, "Unable to restore your account session. Please try again."),
          );
          setAuthBootstrapState("error");
        });
      }
    }
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (getDataMode() !== "supabase") return;
    let active = true;
    if (authBootstrapState !== "authenticated" || !currentUser) {
      return () => {
        active = false;
      };
    }
    const loadCatalog = async () => {
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const repository = createSupabaseRepositories().catalog;
        const [nextStudios, nextBarbers] = await Promise.all([
          repository.listStudios(),
          repository.listBarbers(),
        ]);
        if (!active) return;
        setStudios(nextStudios);
        setBarbers(nextBarbers);
      } catch (error) {
        if (active) setCatalogError(getErrorMessage(error));
      } finally {
        if (active) setCatalogLoading(false);
      }
    };
    void loadCatalog();
    return () => {
      active = false;
    };
  }, [authBootstrapState, currentUser]);

  useEffect(() => {
    if (getDataMode() !== "supabase" || !currentUser) return;
    void refreshMessages();
  }, [authBootstrapState, currentUser, refreshMessages]);

  useEffect(() => {
    if (getDataMode() !== "supabase") return;
    let active = true;
    if (!currentUser) {
      Promise.resolve().then(() => {
        if (!active) return;
        setBookings([]);
        setBookingLoading(false);
        setHydrated(authBootstrapState !== "loading");
      });
      return () => {
        active = false;
      };
    }
    const loadBookings = async () => {
      setBookingLoading(true);
      setBookingError(null);
      try {
        const bookingRepository = createSupabaseRepositories().booking;
        const nextBookings =
          role === "customer"
            ? await bookingRepository.listMine(currentUser.id)
            : await bookingRepository.listForProvider(currentUser.id);
        if (!active) return;
        setBookings(nextBookings);
      } catch (error) {
        if (active) setBookingError(getErrorMessage(error));
      } finally {
        if (active) {
          setBookingLoading(false);
          setHydrated(true);
        }
      }
    };
    void loadBookings();
    return () => {
      active = false;
    };
  }, [authBootstrapState, currentUser, role]);

  useEffect(() => {
    if (!hydrated || getDataMode() !== "local") return;
    writeState({ version: 1, role, bookings, messages, preferences }).catch(() =>
      setPersistenceError("Changes could not be saved locally."),
    );
  }, [bookings, hydrated, messages, preferences, role]);

  const listServices = useCallback(
    async (barberId: string) =>
      getDataMode() === "local"
        ? localServices
        : createSupabaseRepositories().catalog.listServices(barberId),
    [],
  );
  const listOpenTimes = useCallback(
    async (barberId: string, serviceId: string, ignoreBookingId?: string) =>
      getDataMode() === "local"
        ? []
        : createSupabaseRepositories().schedule.listOpenTimes(barberId, serviceId, ignoreBookingId),
    [],
  );
  const getWeeklySchedule = useCallback(async (barberId: string) => {
    if (getDataMode() === "local") throw new Error("Weekly hours need the live app.");
    return createSupabaseRepositories().schedule.getWeeklySchedule(barberId);
  }, []);
  const setWeeklyHours = useCallback(
    async (barberId: string, hours: WeeklyHours[], bufferMinutes: number) => {
      if (getDataMode() === "local") throw new Error("Weekly hours need the live app.");
      return createSupabaseRepositories().schedule.setWeeklyHours(barberId, hours, bufferMinutes);
    },
    [],
  );
  const setDayOff = useCallback(async (barberId: string, day: string, off: boolean) => {
    if (getDataMode() === "local") throw new Error("Weekly hours need the live app.");
    return createSupabaseRepositories().schedule.setDayOff(barberId, day, off);
  }, []);
  const findBarberIdByHandle = useCallback(async (handle: string) => {
    const wanted = handle.trim().toLowerCase();
    if (getDataMode() === "local")
      return localBarbers.find((barber) => barber.handle === wanted)?.id;
    return (await createSupabaseRepositories().catalog.findBarberByHandle(wanted))?.id;
  }, []);
  const setMyBookingHandle = useCallback(
    async (handle: string) => {
      if (getDataMode() === "local") throw new Error("Booking links need the live app.");
      const saved = await createSupabaseRepositories().catalog.setMyBookingHandle(handle);
      setBarbers((current) =>
        current.map((barber) =>
          barber.id === currentUser?.id ? { ...barber, handle: saved } : barber,
        ),
      );
      return saved;
    },
    [currentUser],
  );
  const listProviderSlots = useCallback(
    async (barberId: string, from: string, to: string) => {
      if (getDataMode() === "local" || !currentUser) return [];
      return createSupabaseRepositories().availability.listProviderSlots(
        currentUser.id,
        barberId,
        from,
        to,
      );
    },
    [currentUser],
  );
  const addProviderSlot = useCallback(
    async (barberId: string, startsAt: string, endsAt: string) => {
      if (getDataMode() === "local" || !currentUser)
        throw new Error("Authenticated provider required");
      return createSupabaseRepositories().availability.addProviderSlot(
        currentUser.id,
        barberId,
        startsAt,
        endsAt,
      );
    },
    [currentUser],
  );
  const removeProviderSlot = useCallback(
    async (slotId: string) => {
      if (getDataMode() === "local" || !currentUser)
        throw new Error("Authenticated provider required");
      return createSupabaseRepositories().availability.removeProviderSlot(currentUser.id, slotId);
    },
    [currentUser],
  );
  const reopenProviderSlot = useCallback(
    async (slotId: string) => {
      if (getDataMode() === "local" || !currentUser)
        throw new Error("Authenticated provider required");
      return createSupabaseRepositories().availability.reopenProviderSlot(currentUser.id, slotId);
    },
    [currentUser],
  );

  const value = useMemo<AppStore>(
    () => ({
      role,
      currentUser,
      bookings,
      messages,
      preferences,
      hydrated,
      authBootstrapState,
      authError,
      authNotice,
      persistenceError,
      studios,
      barbers,
      catalogLoading,
      catalogError,
      bookingLoading,
      bookingError,
      setRole: (nextRole) => {
        if (getDataMode() === "local") setRole(nextRole);
      },
      addBooking: (booking) => {
        if (getDataMode() !== "local") throw new Error("Use createBooking for Supabase bookings");
        const next = addBooking(bookings, {
          ...booking,
          cancellationPolicy: CANCELLATION_POLICY,
        });
        setBookings(next);
        return next[next.length - 1].id;
      },
      createBooking: async (input, idempotencyKey) => {
        if (getDataMode() === "local") {
          const barber = barbers.find((item) => item.id === input.barberId);
          const studio = studios.find((item) => item.id === barber?.studioId);
          const service = localServices.find((item) => item.id === input.serviceId);
          const next = addBooking(bookings, {
            serviceId: input.serviceId,
            serviceName: service?.name ?? input.serviceId,
            barberId: input.barberId,
            barberName: barber?.name ?? input.barberId,
            studioId: studio?.id ?? "",
            studioName: studio?.name ?? "",
            startsAt: input.startsAt,
            price: service?.price ?? 0,
          });
          setBookings(next);
          return next[next.length - 1];
        }
        if (!currentUser) throw new Error("Sign in to book an appointment");
        const booking = await createSupabaseRepositories().booking.create(
          currentUser.id,
          input,
          idempotencyKey,
        );
        setBookings((current) => [...current.filter((item) => item.id !== booking.id), booking]);
        return booking;
      },
      updateBookingStatus: async (id, status, keepTimeOpen = false) => {
        if (getDataMode() === "local") {
          setBookings((current) => updateBookingStatus(current, id, status, !keepTimeOpen));
          return;
        }
        if (!currentUser) throw new Error("Sign in to update bookings");
        const booking = await createSupabaseRepositories().booking.updateStatus(
          currentUser.id,
          id,
          status,
          keepTimeOpen,
        );
        setBookings((current) => [...current.filter((item) => item.id !== booking.id), booking]);
      },
      getBooking: async (id) => {
        if (getDataMode() === "local") {
          const booking = bookings.find((item) => item.id === id);
          if (!booking) throw new Error("Booking not found");
          return booking;
        }
        if (!currentUser) throw new Error("Sign in to view this booking");
        const repository = createSupabaseRepositories().booking;
        if (role === "customer") {
          if (!repository.getById)
            throw new Error("Booking lookup is not supported by the backend");
        } else if (!repository.getForProvider) {
          throw new Error("Provider booking lookup is not supported by the backend");
        }
        const getCustomerBooking = repository.getById;
        const getProviderBooking = repository.getForProvider;
        const booking =
          role === "customer"
            ? await getCustomerBooking!(currentUser.id, id)
            : await getProviderBooking!(currentUser.id, id);
        setBookings((current) => [...current.filter((item) => item.id !== booking.id), booking]);
        return booking;
      },
      listServices,
      listOpenTimes,
      getWeeklySchedule,
      setWeeklyHours,
      setDayOff,
      findBarberIdByHandle,
      setMyBookingHandle,
      listProviderSlots,
      addProviderSlot,
      removeProviderSlot,
      reopenProviderSlot,
      refreshBookings,
      refreshCatalog: async () => {
        if (getDataMode() !== "supabase") return;
        setCatalogLoading(true);
        setCatalogError(null);
        try {
          const repository = createSupabaseRepositories().catalog;
          const [nextStudios, nextBarbers] = await Promise.all([
            repository.listStudios(),
            repository.listBarbers(),
          ]);
          setStudios(nextStudios);
          setBarbers(nextBarbers);
        } catch (error) {
          setCatalogError(getErrorMessage(error));
          throw error;
        } finally {
          setCatalogLoading(false);
        }
      },
      rescheduleBooking: async (id, startsAt) => {
        if (getDataMode() === "local") {
          setBookings(updateBookingTime(bookings, id, startsAt));
          return;
        }
        if (!currentUser) throw new Error("Sign in to reschedule an appointment");
        const booking = await createSupabaseRepositories().booking.reschedule(
          currentUser.id,
          id,
          startsAt,
        );
        setBookings((current) => [...current.filter((item) => item.id !== booking.id), booking]);
      },
      cancelBooking: async (id) => {
        if (getDataMode() === "local") {
          setBookings((current) => updateBookingStatus(current, id, "cancelled"));
          return;
        }
        if (!currentUser) throw new Error("Sign in to cancel an appointment");
        const booking = await createSupabaseRepositories().booking.cancel(currentUser.id, id);
        setBookings((current) => [...current.filter((item) => item.id !== booking.id), booking]);
      },
      restoreBooking: (id) => {
        if (getDataMode() === "local") setBookings(restoreBooking(bookings, id));
      },
      completeBooking: (id) => {
        if (getDataMode() === "local")
          setBookings((current) => updateBookingStatus(current, id, "completed"));
      },
      resetDemoData: () => {
        if (getDataMode() !== "local") return;
        setRole("customer");
        setBookings(seedBookings);
        setMessages(seedMessages);
        setPreferences(defaultPreferences);
        setPersistenceError(null);
      },
      messageLoading,
      messageError,
      refreshMessages,
      sendMessage: async (
        message,
        idempotencyKey = `message-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      ) => {
        if (getDataMode() === "local") {
          setMessages((current) => appendMessage(current, message));
          return;
        }
        if (!currentUser) throw new Error("Sign in to send a message");
        const sent = await createSupabaseRepositories().message.send(
          currentUser.id,
          message.conversationId,
          message.body,
          idempotencyKey,
        );
        setMessages((current) => addSentMessage(current, sent));
      },
      loadConversation: async (conversationId) => {
        if (getDataMode() !== "supabase" || !currentUser) return;
        const loaded = await createSupabaseRepositories().message.listConversation(
          currentUser.id,
          conversationId,
        );
        setMessages((current) => replaceConversation(current, conversationId, loaded));
      },
      markMessagesRead: async (conversationId) => {
        if (getDataMode() === "local") {
          setMessages((current) => markMessagesRead(current, conversationId));
          return;
        }
        if (!currentUser) return;
        await createSupabaseRepositories().message.markRead(currentUser.id, conversationId);
        setMessages((current) => markMessagesRead(current, conversationId));
      },
      clearPersistenceError: () => setPersistenceError(null),
      updatePreferences: (changes) => setPreferences((current) => ({ ...current, ...changes })),
      signIn: async (credentials) => {
        if (getDataMode() === "local") return { user: null, requiresEmailConfirmation: false };
        setAuthError(null);
        try {
          return await createSupabaseRepositories().session.signIn(credentials);
        } catch (error) {
          setAuthError(getErrorMessage(error));
          throw error;
        }
      },
      signUp: async (credentials) => {
        if (getDataMode() === "local") return { user: null, requiresEmailConfirmation: false };
        setAuthError(null);
        try {
          return await createSupabaseRepositories().session.signUp(credentials);
        } catch (error) {
          setAuthError(getErrorMessage(error));
          throw error;
        }
      },
      signOut: async () => {
        if (getDataMode() === "local") return;
        setAuthError(null);
        try {
          const repositories = createSupabaseRepositories();
          // Unlink first: once signed out, this phone may no longer remove its own address.
          await unlinkThisPhone(repositories.reminder);
          await repositories.session.signOut();
        } catch (error) {
          setAuthError(getErrorMessage(error));
          throw error;
        }
      },
      deleteAccount: async () => {
        if (getDataMode() === "local") throw new Error("Account deletion needs the live app.");
        // The photo file goes first: once the account is gone, nobody can remove it. If the
        // deletion is then refused (upcoming appointments), the barber can add a photo again.
        const me = currentUser;
        if (me && barbers.find((barber) => barber.id === me.id)?.photoUrl)
          await createSupabasePhotoRepository()
            .remove(me.id)
            .catch(() => undefined);
        await createSupabaseRepositories().session.deleteAccount();
        setAuthNotice("Your account was deleted.");
      },
      requestPasswordReset: async (email) => {
        if (getDataMode() === "local") return;
        await createSupabaseRepositories().session.requestPasswordReset(email);
      },
      resetPassword: async (input) => {
        if (getDataMode() === "local") return;
        try {
          await createSupabaseRepositories().session.resetPassword(input);
        } catch (error) {
          // The code briefly signed them in, which may have replaced the reset form,
          // so also leave the reason on the sign-in screen.
          if (error instanceof PasswordNotChangedError)
            setAuthNotice(
              `Your password was not changed: ${error.message} Ask for a new code and try again.`,
            );
          throw error;
        }
      },
      retryAuthBootstrap: async () => {
        if (getDataMode() === "local") return;
        const version = ++authRequestVersion.current;
        setAuthError(null);
        setAuthBootstrapState("loading");
        try {
          const user = await createSupabaseRepositories().session.getCurrentUser();
          if (version !== authRequestVersion.current) return;
          setCurrentUser(user);
          if (user) setRole(user.role);
          setAuthBootstrapState(user ? "authenticated" : "unauthenticated");
        } catch (error) {
          if (isSessionEnded(error)) {
            setAuthNotice(error.message);
            if (version === authRequestVersion.current) {
              setCurrentUser(null);
              setAuthBootstrapState("unauthenticated");
            }
            return;
          }
          if (version !== authRequestVersion.current) return;
          setAuthError(getErrorMessage(error));
          setAuthBootstrapState("error");
          throw error;
        }
      },
    }),
    [
      authBootstrapState,
      authError,
      authNotice,
      barbers,
      bookings,
      bookingError,
      bookingLoading,
      catalogError,
      catalogLoading,
      currentUser,
      hydrated,
      listOpenTimes,
      getWeeklySchedule,
      setWeeklyHours,
      setDayOff,
      findBarberIdByHandle,
      setMyBookingHandle,
      listProviderSlots,
      addProviderSlot,
      removeProviderSlot,
      reopenProviderSlot,
      listServices,
      messageError,
      messageLoading,
      messages,
      persistenceError,
      preferences,
      refreshBookings,
      refreshMessages,
      role,
      studios,
    ],
  );

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useAppStore() {
  const store = useContext(AppStoreContext);
  if (!store) throw new Error("useAppStore must be used inside AppStoreProvider");
  return store;
}

export type { AppStore, Booking, BookingStatus, Role };
