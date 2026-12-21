import type { User as SupabaseUser } from "@supabase/supabase-js";
import type { Role, User } from "@/domain/models";
import {
  PasswordNotChangedError,
  type AuthCredentials,
  type AuthResult,
  type AuthStateListener,
  type SessionRepository,
} from "./repositories";
import { getSupabaseClient } from "./supabase-client";
import { getErrorMessage } from "../domain/error";

type SessionClient = {
  auth: {
    getUser: () => Promise<{ data: { user: SupabaseUser | null }; error: Error | null }>;
    onAuthStateChange: (
      callback: (_event: string, session: { user: SupabaseUser } | null) => void,
    ) => { data: { subscription: { unsubscribe: () => void } } };
    signInWithPassword: (credentials: {
      email: string;
      password: string;
    }) => Promise<{ data: { user: SupabaseUser | null }; error: Error | null }>;
    signUp: (options: {
      email: string;
      password: string;
      options?: { data?: Record<string, string> };
    }) => Promise<{ data: { user: SupabaseUser | null }; error: Error | null }>;
    signOut: (options?: { scope?: "local" }) => Promise<{ error: Error | null }>;
    resetPasswordForEmail: (email: string) => Promise<{ error: Error | null }>;
    verifyOtp: (params: {
      email: string;
      token: string;
      type: "recovery";
    }) => Promise<{ data: { user: SupabaseUser | null }; error: Error | null }>;
    updateUser: (attributes: { password: string }) => Promise<{ error: Error | null }>;
  };
  rpc: (name: "delete_my_account") => PromiseLike<{ error: Error | null }>;
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string,
      ) => {
        maybeSingle: () => Promise<{
          data: { display_name: string; role: unknown } | null;
          error: Error | null;
        }>;
      };
    };
  };
};

/** The saved sign-in belongs to an account that no longer exists, so it was cleared. */
export class SessionEndedError extends Error {
  readonly sessionEnded = true;
  constructor() {
    super("Your saved sign-in is no longer valid. Please sign in again.");
    this.name = "SessionEndedError";
  }
}

export function isSessionEnded(error: unknown): error is SessionEndedError {
  return error instanceof Error && error.name === "SessionEndedError";
}

// Answers from the sign-in service that mean the saved session can never work again.
// Network problems and server outages are not in this list, so those still offer Retry.
const ENDED_SESSION_CODES = new Set([
  "user_not_found",
  "session_not_found",
  "bad_jwt",
  "refresh_token_not_found",
]);

function isEndedSessionAnswer(error: Error): boolean {
  const { code, status } = error as Error & { code?: unknown; status?: unknown };
  return (
    (typeof code === "string" && ENDED_SESSION_CODES.has(code)) || status === 401 || status === 403
  );
}

function isNoSavedSession(error: Error): boolean {
  return error.name === "AuthSessionMissingError";
}

function mapProfile(
  authUser: SupabaseUser,
  profile: { display_name: string; role: unknown } | null,
  error: Error | null,
): User {
  if (error) throw error;
  // Every account gets a profile when it is created, so a missing one means the
  // account was removed after this device signed in.
  if (!profile) throw new SessionEndedError();
  if (
    typeof profile.role !== "string" ||
    !["customer", "barber", "owner", "admin"].includes(profile.role)
  )
    throw new Error("Authenticated user profile has an invalid role");
  return { id: authUser.id, displayName: profile.display_name, role: profile.role as Role };
}

export function createSupabaseSessionRepository(client?: SessionClient | null): SessionRepository {
  const configuredClient =
    client === undefined ? (getSupabaseClient() as unknown as SessionClient | null) : client;
  const requireClient = () => {
    if (!configuredClient) throw new Error("Supabase is not configured");
    return configuredClient;
  };

  const getProfile = async (authUser: SupabaseUser | null): Promise<User | null> => {
    if (!authUser) return null;
    const result = await requireClient()
      .from("users")
      .select("display_name, role")
      .eq("id", authUser.id)
      .maybeSingle();
    return mapProfile(authUser, result.data, result.error);
  };

  let authStateVersion = 0;

  // Forget the saved session on this device only; the server may not know it any more.
  const endSession = async () => {
    try {
      await requireClient().auth.signOut({ scope: "local" });
    } catch {
      // Already gone; nothing else to clear.
    }
  };

  const getProfileOrEndSession = async (authUser: SupabaseUser | null) => {
    try {
      return await getProfile(authUser);
    } catch (error) {
      if (isSessionEnded(error)) await endSession();
      throw error;
    }
  };

  const getCurrentUser = async () => {
    const result = await requireClient().auth.getUser();
    if (result.error) {
      if (isNoSavedSession(result.error)) return null;
      if (isEndedSessionAnswer(result.error)) {
        await endSession();
        throw new SessionEndedError();
      }
      throw result.error;
    }
    return getProfileOrEndSession(result.data.user);
  };

  const subscribeToAuthState = (listener: AuthStateListener) => {
    const result = requireClient().auth.onAuthStateChange((_event, session) => {
      const version = ++authStateVersion;
      if (!session?.user) {
        listener(null);
        return;
      }
      void getProfile(session.user)
        .then((user) => {
          if (version === authStateVersion) listener(user);
        })
        .catch((error: unknown) => {
          if (isSessionEnded(error)) {
            // Tell the app first: clearing the session fires another event that would hide why.
            if (version === authStateVersion) listener(null, error);
            void endSession();
            return;
          }
          if (version === authStateVersion)
            listener(null, new Error(getErrorMessage(error, "Unable to load your account.")));
        });
    });
    return () => result.data.subscription.unsubscribe();
  };

  const authenticate = async (
    credentials: AuthCredentials,
    mode: "signIn" | "signUp",
  ): Promise<AuthResult> => {
    const result =
      mode === "signIn"
        ? await requireClient().auth.signInWithPassword(credentials)
        : await requireClient().auth.signUp({
            email: credentials.email,
            password: credentials.password,
            options: {
              data: credentials.displayName ? { display_name: credentials.displayName } : undefined,
            },
          });
    if (result.error) throw result.error;
    const user = await getProfileOrEndSession(result.data.user);
    return { user, requiresEmailConfirmation: mode === "signUp" && !result.data.user };
  };

  return {
    getCurrentUser,
    subscribeToAuthState,
    signIn: (credentials) => authenticate(credentials, "signIn"),
    signUp: (credentials) => authenticate(credentials, "signUp"),
    signOut: async () => {
      const result = await requireClient().auth.signOut();
      if (result.error) throw result.error;
    },
    requestPasswordReset: async (email) => {
      const result = await requireClient().auth.resetPasswordForEmail(email);
      if (result.error) throw result.error;
    },
    resetPassword: async ({ email, code, newPassword }) => {
      const verified = await requireClient().auth.verifyOtp({
        email,
        token: code,
        type: "recovery",
      });
      if (verified.error) {
        const { status } = verified.error as Error & { status?: unknown };
        // Wrong and expired codes come back as 403 (older servers used 401).
        if (status === 401 || status === 403)
          throw new Error("That code is wrong or has expired. Ask for a new code.");
        throw verified.error;
      }
      const updated = await requireClient().auth.updateUser({ password: newPassword });
      if (updated.error) {
        // The code signed them in but the password did not change; sign out so the old
        // password still works and they can try again with a new code.
        await endSession();
        throw new PasswordNotChangedError(updated.error.message);
      }
    },
    deleteAccount: async () => {
      const result = await requireClient().rpc("delete_my_account");
      if (result.error) throw result.error;
      // The account is gone, so the server can't sign it out; just forget it on this device.
      await endSession();
    },
    updateRoleForDemo: async (role) => ({ id: "demo", displayName: "Demo", role }),
  };
}
