import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-linking", () => ({ createURL: (path: string) => `fadesociety://${path.slice(1)}` }));

const { bookingLinkUrl, checkHandle, normalizeHandle } = await import("../src/domain/booking-link");

describe("booking link names", () => {
  it("accepts letters, numbers and single hyphens", () => {
    expect(checkHandle("jordan-fade")).toBeNull();
    expect(checkHandle("  Jordan-Fade2 ")).toBeNull();
    expect(normalizeHandle("  Jordan-Fade2 ")).toBe("jordan-fade2");
  });

  it("explains what is wrong", () => {
    expect(checkHandle("ab")).toMatch(/3 to 30/);
    expect(checkHandle("a".repeat(31))).toMatch(/3 to 30/);
    for (const bad of ["two--hyphens", "-start", "end-", "spa ce", "émile"])
      expect(checkHandle(bad)).toMatch(/single hyphens/);
  });
});

describe("booking link address", () => {
  it("uses the web site's address when there is one", () => {
    expect(bookingLinkUrl("jordan-fade", "https://fade.example")).toBe(
      "https://fade.example/b/jordan-fade",
    );
  });

  it("uses the configured web address in the phone app", () => {
    vi.stubEnv("EXPO_PUBLIC_WEB_URL", "https://fade.example/");
    expect(bookingLinkUrl("jordan-fade")).toBe("https://fade.example/b/jordan-fade");
    vi.unstubAllEnvs();
  });

  it("falls back to an app link before there is a web address", () => {
    vi.stubEnv("EXPO_PUBLIC_WEB_URL", "");
    expect(bookingLinkUrl("jordan-fade")).toBe("fadesociety://b/jordan-fade");
    vi.unstubAllEnvs();
  });
});
