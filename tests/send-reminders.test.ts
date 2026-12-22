import { describe, expect, it, vi } from "vitest";
import {
  EXPO_PUSH_URL,
  RESEND_URL,
  isAuthorizedRun,
  reminderText,
  sendDueReminders,
  type DueReminder,
  type ReminderDeps,
} from "../supabase/functions/send-reminders/reminders";

function reminder(overrides: Partial<DueReminder> = {}): DueReminder {
  return {
    booking_id: "booking-1",
    kind: "day_before",
    customer_id: "client-1",
    email: "client@example.com",
    push_tokens: ["ExponentPushToken[aaa]"],
    service_name: "Skin fade",
    barber_name: "Marcus J.",
    studio_name: "Northline Studio",
    starts_at: "2027-01-06T15:00:00Z",
    starts_local: "Wednesday, Jan 6 at 9:00 AM",
    ...overrides,
  };
}

type Call = { url: string; body: unknown; headers: Record<string, string> };

function makeDeps(
  due: DueReminder[],
  answer: (url: string, body: unknown) => Response | Promise<Response>,
  settings: ReminderDeps["settings"] = {
    resendApiKey: "re_test",
    emailFrom: "Fade Society <a@b.c>",
  },
) {
  const calls: Call[] = [];
  const forgotten: string[][] = [];
  const deps: ReminderDeps = {
    claimDueReminders: async () => due,
    forgetPushTokens: async (tokens) => {
      forgotten.push(tokens);
    },
    fetch: (async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      calls.push({ url, body, headers: init.headers as Record<string, string> });
      return answer(url, body);
    }) as typeof fetch,
    settings,
  };
  return { deps, calls, forgotten };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const allOk = (_url: string, body: unknown) =>
  _url === EXPO_PUSH_URL
    ? json({ data: (body as unknown[]).map(() => ({ status: "ok", id: "ticket" })) })
    : json({ id: "email" });

describe("reminder wording", () => {
  it("names the cut, barber, shop and local time", () => {
    expect(reminderText(reminder())).toEqual({
      title: "Appointment reminder",
      body: "Skin fade with Marcus J. at Northline Studio, Wednesday, Jan 6 at 9:00 AM. Need to change it? Open Fade Society.",
    });
    expect(reminderText(reminder({ kind: "two_hours" })).title).toBe("Your cut is in 2 hours");
  });
});

describe("sending reminders", () => {
  it("notifies every phone the client has and opens their bookings when tapped", async () => {
    const { deps, calls } = makeDeps(
      [reminder({ push_tokens: ["ExponentPushToken[a]", "ExponentPushToken[b]"] })],
      allOk,
    );

    expect(await sendDueReminders(deps)).toEqual({ due: 1, pushed: 1, emailed: 0, notSent: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(EXPO_PUSH_URL);
    expect(calls[0].body).toEqual([
      expect.objectContaining({
        to: "ExponentPushToken[a]",
        channelId: "reminders",
        data: { bookingId: "booking-1", url: "/bookings" },
      }),
      expect.objectContaining({ to: "ExponentPushToken[b]" }),
    ]);
  });

  it("emails clients with no phone linked", async () => {
    const { deps, calls } = makeDeps([reminder({ push_tokens: [] })], allOk);

    expect(await sendDueReminders(deps)).toEqual({ due: 1, pushed: 0, emailed: 1, notSent: 0 });
    expect(calls.map((call) => call.url)).toEqual([RESEND_URL]);
    expect(calls[0].body).toMatchObject({
      to: ["client@example.com"],
      subject: "Appointment reminder",
    });
    expect(calls[0].headers.authorization).toBe("Bearer re_test");
  });

  it("forgets phones Expo says are gone and emails instead", async () => {
    const { deps, forgotten, calls } = makeDeps([reminder()], (url) =>
      url === EXPO_PUSH_URL
        ? json({ data: [{ status: "error", details: { error: "DeviceNotRegistered" } }] })
        : json({ id: "email" }),
    );

    expect(await sendDueReminders(deps)).toEqual({ due: 1, pushed: 0, emailed: 1, notSent: 0 });
    expect(forgotten).toEqual([["ExponentPushToken[aaa]"]]);
    expect(calls.map((call) => call.url)).toEqual([EXPO_PUSH_URL, RESEND_URL]);
  });

  it("falls back to email when Expo cannot be reached", async () => {
    const { deps } = makeDeps([reminder()], (url) => {
      if (url === EXPO_PUSH_URL) throw new Error("offline");
      return json({ id: "email" });
    });
    expect(await sendDueReminders(deps)).toMatchObject({ pushed: 0, emailed: 1 });
  });

  it("counts reminders it could not send when email is not set up", async () => {
    const { deps, calls } = makeDeps([reminder({ push_tokens: [] })], allOk, {});
    expect(await sendDueReminders(deps)).toEqual({ due: 1, pushed: 0, emailed: 0, notSent: 1 });
    expect(calls).toEqual([]);
  });

  it("sends phones in groups of 100, as Expo asks", async () => {
    const due = Array.from({ length: 150 }, (_, index) =>
      reminder({ booking_id: `booking-${index}`, push_tokens: [`ExponentPushToken[${index}]`] }),
    );
    const { deps, calls } = makeDeps(due, allOk, { expoAccessToken: "expo-secret" });

    expect(await sendDueReminders(deps)).toMatchObject({ due: 150, pushed: 150 });
    expect(calls.map((call) => (call.body as unknown[]).length)).toEqual([100, 50]);
    expect(calls[0].headers.authorization).toBe("Bearer expo-secret");
  });

  it("sends nothing when nothing is due", async () => {
    const fetchSpy = vi.fn();
    const { deps } = makeDeps([], allOk);
    deps.fetch = fetchSpy as unknown as typeof fetch;
    expect(await sendDueReminders(deps)).toEqual({ due: 0, pushed: 0, emailed: 0, notSent: 0 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("who may start a run", () => {
  const secret = "s".repeat(40);
  it("needs the scheduled job's secret", () => {
    expect(isAuthorizedRun(`Bearer ${secret}`, secret)).toBe(true);
    expect(isAuthorizedRun(`Bearer ${"t".repeat(40)}`, secret)).toBe(false);
    expect(isAuthorizedRun(null, secret)).toBe(false);
  });
  it("refuses every run until a long secret is set", () => {
    expect(isAuthorizedRun("Bearer ", undefined)).toBe(false);
    expect(isAuthorizedRun("Bearer short", "short")).toBe(false);
  });
});
