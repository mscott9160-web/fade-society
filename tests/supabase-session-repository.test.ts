import type { User as SupabaseUser } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  createSupabaseSessionRepository,
  isSessionEnded,
} from "../src/data/supabase-session-repository";
import { PasswordNotChangedError } from "../src/data/repositories";

const authUser = { id: "user-1" } as SupabaseUser;

function createClient() {
  const getUser = vi.fn(
    async (): Promise<{ data: { user: SupabaseUser | null }; error: Error | null }> => ({
      data: { user: authUser },
      error: null,
    }),
  );
  const signInWithPassword = vi.fn(async () => ({ data: { user: authUser }, error: null }));
  const signUp = vi.fn(
    async (): Promise<{ data: { user: SupabaseUser | null }; error: Error | null }> => ({
      data: { user: authUser },
      error: null,
    }),
  );
  const signOut = vi.fn(async () => ({ error: null }));
  const resetPasswordForEmail = vi.fn(async (): Promise<{ error: Error | null }> => ({
    error: null,
  }));
  const verifyOtp = vi.fn(
    async (): Promise<{ data: { user: SupabaseUser | null }; error: Error | null }> => ({
      data: { user: authUser },
      error: null,
    }),
  );
  const updateUser = vi.fn(async (): Promise<{ error: Error | null }> => ({ error: null }));
  const rpc = vi.fn(async (): Promise<{ error: Error | null }> => ({ error: null }));
  const unsubscribe = vi.fn();
  const onAuthStateChange = vi.fn(
    (callback: (_event: string, session: { user: SupabaseUser } | null) => void) => ({
      data: { subscription: { unsubscribe } },
    }),
  );
  const maybeSingle = vi.fn(
    async (): Promise<{
      data: { display_name: string; role: "barber" } | null;
      error: Error | null;
    }> => ({ data: { display_name: "Morgan", role: "barber" }, error: null }),
  );
  const client = {
    auth: {
      getUser,
      signInWithPassword,
      signUp,
      signOut,
      onAuthStateChange,
      resetPasswordForEmail,
      verifyOtp,
      updateUser,
    },
    rpc,
    from: vi.fn(() => ({ select: vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle })) })) })),
  };
  return {
    client,
    rpc,
    getUser,
    signInWithPassword,
    signUp,
    signOut,
    resetPasswordForEmail,
    verifyOtp,
    updateUser,
    maybeSingle,
    onAuthStateChange,
    unsubscribe,
  };
}

describe("Supabase session repository", () => {
  it("maps the server profile role for the current authenticated user", async () => {
    const { client } = createClient();
    const repository = createSupabaseSessionRepository(client);

    await expect(repository.getCurrentUser()).resolves.toEqual({
      id: "user-1",
      displayName: "Morgan",
      role: "barber",
    });
  });

  it("returns no user when Supabase has no session", async () => {
    const { client, getUser } = createClient();
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    const repository = createSupabaseSessionRepository(client);

    await expect(repository.getCurrentUser()).resolves.toBeNull();
  });

  it("delegates sign-in and sign-up, including optional display name metadata", async () => {
    const { client, signInWithPassword, signUp } = createClient();
    const repository = createSupabaseSessionRepository(client);

    await repository.signIn({ email: "morgan@example.com", password: "secret" });
    await repository.signUp({
      email: "new@example.com",
      password: "secret",
      displayName: "New User",
    });

    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "morgan@example.com",
      password: "secret",
    });
    expect(signUp).toHaveBeenCalledWith({
      email: "new@example.com",
      password: "secret",
      options: { data: { display_name: "New User" } },
    });
  });

  it("distinguishes email confirmation signup from an authenticated signup", async () => {
    const { client, signUp } = createClient();
    signUp.mockResolvedValue({ data: { user: null }, error: null });
    const repository = createSupabaseSessionRepository(client);

    await expect(
      repository.signUp({ email: "new@example.com", password: "secret" }),
    ).resolves.toEqual({
      user: null,
      requiresEmailConfirmation: true,
    });
  });

  it("signs out through Supabase", async () => {
    const { client, signOut } = createClient();
    await createSupabaseSessionRepository(client).signOut();
    expect(signOut).toHaveBeenCalledWith();
  });

  it("clears a saved sign-in whose account has no profile any more", async () => {
    const { client, signOut, maybeSingle } = createClient();
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const error = await createSupabaseSessionRepository(client)
      .getCurrentUser()
      .catch((caught: unknown) => caught);

    expect(isSessionEnded(error)).toBe(true);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("clears a saved sign-in the server says no longer exists", async () => {
    const { client, getUser, signOut } = createClient();
    getUser.mockResolvedValue({
      data: { user: null },
      error: Object.assign(new Error("User from sub claim in JWT does not exist"), {
        status: 403,
        code: "user_not_found",
      }),
    });
    const error = await createSupabaseSessionRepository(client)
      .getCurrentUser()
      .catch((caught: unknown) => caught);

    expect(isSessionEnded(error)).toBe(true);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("keeps the saved sign-in when the server cannot be reached", async () => {
    const { client, getUser, signOut } = createClient();
    getUser.mockResolvedValue({
      data: { user: null },
      error: Object.assign(new Error("Failed to fetch"), { status: 0 }),
    });

    await expect(createSupabaseSessionRepository(client).getCurrentUser()).rejects.toThrow(
      "Failed to fetch",
    );
    expect(signOut).not.toHaveBeenCalled();
  });

  it("treats no saved sign-in as signed out, not as an error", async () => {
    const { client, getUser } = createClient();
    const missing = new Error("Auth session missing!");
    missing.name = "AuthSessionMissingError";
    getUser.mockResolvedValue({ data: { user: null }, error: missing });

    await expect(createSupabaseSessionRepository(client).getCurrentUser()).resolves.toBeNull();
  });

  it("reports an ended sign-in from a sign-in event before clearing it", async () => {
    const { client, onAuthStateChange, maybeSingle, signOut } = createClient();
    maybeSingle.mockResolvedValue({ data: null, error: null });
    const listener = vi.fn();
    createSupabaseSessionRepository(client).subscribeToAuthState(listener);
    onAuthStateChange.mock.calls[0][0]("INITIAL_SESSION", { user: authUser });

    await vi.waitFor(() => expect(listener).toHaveBeenCalled());
    expect(listener.mock.calls[0][0]).toBeNull();
    expect(isSessionEnded(listener.mock.calls[0][1])).toBe(true);
    await vi.waitFor(() => expect(signOut).toHaveBeenCalledWith({ scope: "local" }));
  });

  it("emits no session and mapped users for auth state transitions and unsubscribes", async () => {
    const { client, onAuthStateChange, unsubscribe } = createClient();
    const repository = createSupabaseSessionRepository(client);
    const listener = vi.fn();
    const stop = repository.subscribeToAuthState(listener);
    const callback = onAuthStateChange.mock.calls[0][0];

    callback("SIGNED_OUT", null);
    expect(listener).toHaveBeenCalledWith(null);
    callback("SIGNED_IN", { user: authUser });
    await vi.waitFor(() =>
      expect(listener).toHaveBeenCalledWith({
        id: "user-1",
        displayName: "Morgan",
        role: "barber",
      }),
    );
    stop();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("ignores a stale profile response after a newer auth event", async () => {
    const { client, onAuthStateChange, maybeSingle } = createClient();
    let resolveOldProfile:
      | ((value: {
          data: { display_name: string; role: "barber" } | null;
          error: Error | null;
        }) => void)
      | undefined;
    maybeSingle.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOldProfile = resolve;
        }),
    );
    const repository = createSupabaseSessionRepository(client);
    const listener = vi.fn();
    repository.subscribeToAuthState(listener);
    const callback = onAuthStateChange.mock.calls[0][0];

    callback("SIGNED_IN", { user: authUser });
    callback("SIGNED_OUT", null);
    resolveOldProfile?.({ data: { display_name: "Morgan", role: "barber" }, error: null });
    await vi.waitFor(() => expect(listener).toHaveBeenCalledWith(null));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("asks for a reset code by email", async () => {
    const { client, resetPasswordForEmail } = createClient();
    await createSupabaseSessionRepository(client).requestPasswordReset("morgan@example.com");
    expect(resetPasswordForEmail).toHaveBeenCalledWith("morgan@example.com");
  });

  it("checks the code, then sets the new password", async () => {
    const { client, verifyOtp, updateUser, signOut } = createClient();
    await createSupabaseSessionRepository(client).resetPassword({
      email: "morgan@example.com",
      code: "123456",
      newPassword: "new-secret",
    });
    expect(verifyOtp).toHaveBeenCalledWith({
      email: "morgan@example.com",
      token: "123456",
      type: "recovery",
    });
    expect(updateUser).toHaveBeenCalledWith({ password: "new-secret" });
    expect(signOut).not.toHaveBeenCalled();
  });

  it("explains a wrong or expired code and changes nothing", async () => {
    const { client, verifyOtp, updateUser } = createClient();
    verifyOtp.mockResolvedValue({
      data: { user: null },
      error: Object.assign(new Error("Token has expired or is invalid"), { status: 403 }),
    });
    await expect(
      createSupabaseSessionRepository(client).resetPassword({
        email: "morgan@example.com",
        code: "000000",
        newPassword: "new-secret",
      }),
    ).rejects.toThrow("wrong or has expired");
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("signs back out when the new password is refused", async () => {
    const { client, updateUser, signOut } = createClient();
    updateUser.mockResolvedValue({
      error: new Error("New password should be different from the old password."),
    });
    const error = await createSupabaseSessionRepository(client)
      .resetPassword({ email: "morgan@example.com", code: "123456", newPassword: "same" })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PasswordNotChangedError);
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("deletes the account, then forgets it on this device only", async () => {
    const { client, rpc, signOut } = createClient();
    await createSupabaseSessionRepository(client).deleteAccount();
    expect(rpc).toHaveBeenCalledWith("delete_my_account");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("keeps the person signed in when deletion is refused", async () => {
    const { client, rpc, signOut } = createClient();
    rpc.mockResolvedValueOnce({
      error: new Error("You still have upcoming appointments with clients."),
    });
    await expect(createSupabaseSessionRepository(client).deleteAccount()).rejects.toThrow(
      /upcoming appointments/,
    );
    expect(signOut).not.toHaveBeenCalled();
  });
});
