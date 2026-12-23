import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = vi.hoisted(() => ({ OS: "android" }));
const storage = vi.hoisted(() => new Map<string, string>());
const notifications = vi.hoisted(() => ({
  permission: "undetermined",
  answer: "granted",
  requested: 0,
  channels: [] as string[],
  listener: null as null | ((response: unknown) => void),
}));

vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("expo-device", () => ({ isDevice: true }));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { extra: { eas: { projectId: "project-1" } } } },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void storage.set(key, value),
    removeItem: async (key: string) => void storage.delete(key),
  },
}));
vi.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4 },
  setNotificationHandler: vi.fn(),
  setNotificationChannelAsync: async (id: string) => void notifications.channels.push(id),
  getPermissionsAsync: async () => ({ status: notifications.permission }),
  requestPermissionsAsync: async () => {
    notifications.requested += 1;
    notifications.permission = notifications.answer;
    return { status: notifications.answer };
  },
  getExpoPushTokenAsync: async ({ projectId }: { projectId: string }) => ({
    data: `ExponentPushToken[${projectId}]`,
  }),
  getLastNotificationResponse: () => null,
  addNotificationResponseReceivedListener: (listener: (response: unknown) => void) => {
    notifications.listener = listener;
    return { remove: () => (notifications.listener = null) };
  },
}));

const { linkThisPhone, unlinkThisPhone, getReminderPermission, onReminderOpened } =
  await import("../src/notifications/phone-reminders");

function makeRepository() {
  return {
    getRemindersEnabled: vi.fn(),
    setRemindersEnabled: vi.fn(),
    registerPushToken: vi.fn(async () => undefined),
    unregisterPushToken: vi.fn(async () => undefined),
  };
}

beforeEach(() => {
  platform.OS = "android";
  storage.clear();
  Object.assign(notifications, {
    permission: "undetermined",
    answer: "granted",
    requested: 0,
    channels: [],
  });
});

describe("linking this phone for reminders", () => {
  it("asks once, then links the phone and remembers it for sign-out", async () => {
    const repository = makeRepository();
    expect(await getReminderPermission()).toBe("undetermined");

    expect(await linkThisPhone(repository, { ask: true })).toBe(true);
    expect(notifications.requested).toBe(1);
    expect(notifications.channels).toEqual(["reminders"]);
    expect(repository.registerPushToken).toHaveBeenCalledWith(
      "ExponentPushToken[project-1]",
      "android",
    );

    await unlinkThisPhone(repository);
    expect(repository.unregisterPushToken).toHaveBeenCalledWith("ExponentPushToken[project-1]");
  });

  it("never asks when linking quietly after sign-in", async () => {
    const repository = makeRepository();
    expect(await linkThisPhone(repository, { ask: false })).toBe(false);
    expect(notifications.requested).toBe(0);
    expect(repository.registerPushToken).not.toHaveBeenCalled();

    notifications.permission = "granted";
    expect(await linkThisPhone(repository, { ask: false })).toBe(true);
  });

  it("explains how to fix notifications that were turned off", async () => {
    notifications.answer = "denied";
    await expect(linkThisPhone(makeRepository(), { ask: true })).rejects.toThrow(
      "Turn them on in your phone's settings",
    );
  });

  it("does nothing on the web", async () => {
    platform.OS = "web";
    const repository = makeRepository();
    expect(await getReminderPermission()).toBe("unsupported");
    expect(await linkThisPhone(repository, { ask: true })).toBe(false);
  });

  it("lets sign-out finish even when unlinking fails", async () => {
    const repository = makeRepository();
    notifications.permission = "granted";
    await linkThisPhone(repository, { ask: false });
    repository.unregisterPushToken.mockRejectedValueOnce(new Error("offline"));
    await expect(unlinkThisPhone(repository)).resolves.toBeUndefined();
  });
});

describe("tapping a reminder", () => {
  it("opens the page the reminder points to", () => {
    const open = vi.fn();
    const stop = onReminderOpened(open);
    notifications.listener?.({
      notification: { request: { content: { data: { url: "/bookings" } } } },
    });
    notifications.listener?.({
      notification: { request: { content: { data: { url: "https://elsewhere.example" } } } },
    });
    for (const url of ["//elsewhere.example", "/delete-account", "/profile"])
      notifications.listener?.({ notification: { request: { content: { data: { url } } } } });
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith("/bookings");
    stop();
    expect(notifications.listener).toBeNull();
  });
});
