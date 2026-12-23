import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.0.0" } } }));
vi.mock("@/data/supabase-client", () => ({
  getDataMode: () => "local",
  getSupabaseClient: () => null,
}));

const { createCrashReporter, installCrashHandlers, scrub } =
  await import("../src/monitoring/crash-reports");

describe("crash reports", () => {
  it("removes email addresses and long numbers", () => {
    expect(
      scrub("Failed for jamie.r+1@example.co.uk at (512) 555-0182 card 4242 4242 4242 4242"),
    ).toBe("Failed for [email] at [number] card [number]");
    expect(scrub("Booking 12 of 3")).toBe("Booking 12 of 3");
  });

  it("sends a cleaned report once per distinct error", async () => {
    const rpc = vi.fn().mockResolvedValue({});
    const report = createCrashReporter(rpc, "android", "1.0.0");
    const error = new TypeError("Cannot read name of undefined for sam@example.com");
    await report(error, { screen: "/bookings" });
    await report(error, { screen: "/bookings" });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(
      "report_app_error",
      expect.objectContaining({
        p_message: "TypeError: Cannot read name of undefined for [email]",
        p_platform: "android",
        p_screen: "/bookings",
        p_app_version: "1.0.0",
        p_fatal: false,
      }),
    );
  });

  it("never throws, and does nothing without a database", async () => {
    const failing = createCrashReporter(vi.fn().mockRejectedValue(new Error("offline")), "web");
    await expect(failing("boom")).resolves.toBeUndefined();
    await expect(createCrashReporter(null, "ios")("boom")).resolves.toBeUndefined();
  });

  it("reports errors nothing else caught, then passes them on", () => {
    const previous = vi.fn();
    let handler: ((error: unknown, isFatal?: boolean) => void) | undefined;
    (globalThis as Record<string, unknown>).ErrorUtils = {
      getGlobalHandler: () => previous,
      setGlobalHandler: (next: typeof handler) => (handler = next),
    };
    const report = vi.fn().mockResolvedValue(undefined);
    installCrashHandlers(report);
    const error = new Error("boom");
    handler?.(error, true);
    expect(report).toHaveBeenCalledWith(error, { fatal: true });
    expect(previous).toHaveBeenCalledWith(error, true);
  });
});
