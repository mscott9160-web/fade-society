import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createSupabaseSessionRepository } from "../../src/data/supabase-session-repository";
import { admin, signedOut } from "./helpers";

const url = process.env.TEST_SUPABASE_URL!;
const anonKey = process.env.TEST_SUPABASE_ANON_KEY!;
const options = { auth: { persistSession: false, autoRefreshToken: false } };

async function newAccount() {
  const email = `${randomUUID()}@example.com`;
  const password = randomUUID();
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  return { email, password };
}

// The emailed code, read the way the sign-in service makes it, without a mailbox.
async function resetCode(email: string) {
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  if (error) throw error;
  return data.properties.email_otp;
}

const signsIn = async (email: string, password: string) =>
  !(await createClient(url, anonKey, options).auth.signInWithPassword({ email, password })).error;

describe("password reset", () => {
  it("sets a new password with the emailed code", async () => {
    const { email, password } = await newAccount();
    const repository = createSupabaseSessionRepository(
      createClient(url, anonKey, options) as never,
    );
    await repository.resetPassword({
      email,
      code: await resetCode(email),
      newPassword: "a-new-password-1",
    });

    expect(await signsIn(email, "a-new-password-1")).toBe(true);
    expect(await signsIn(email, password)).toBe(false);
  });

  it("refuses a wrong code and keeps the old password", async () => {
    const { email, password } = await newAccount();
    await resetCode(email);
    const repository = createSupabaseSessionRepository(
      createClient(url, anonKey, options) as never,
    );
    await expect(
      repository.resetPassword({ email, code: "000000", newPassword: "a-new-password-2" }),
    ).rejects.toThrow(/wrong or has expired/);
    expect(await signsIn(email, password)).toBe(true);
  });

  it("does not say whether an email has an account", async () => {
    const repository = createSupabaseSessionRepository(signedOut as never);
    await expect(
      repository.requestPasswordReset(`${randomUUID()}@example.com`),
    ).resolves.toBeUndefined();
  });
});
