import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { PhonePlatform, ReminderRepository } from "@/data/supabase-reminder-repository";

const TOKEN_KEY = "fade-society:push-token";

export type ReminderPermission = "granted" | "denied" | "undetermined" | "unsupported";

export class ReminderSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReminderSetupError";
  }
}

function phonePlatform(): PhonePlatform | null {
  if (Platform.OS === "ios" || Platform.OS === "android") return Platform.OS;
  return null;
}

/** Shows reminders as a banner even while the app is open. */
export function configureReminderDisplay() {
  if (!phonePlatform()) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function getReminderPermission(): Promise<ReminderPermission> {
  if (!phonePlatform() || !Device.isDevice) return "unsupported";
  const { status } = await Notifications.getPermissionsAsync();
  return status as ReminderPermission;
}

async function getPushToken(ask: boolean): Promise<string | null> {
  if (!phonePlatform()) return null;
  if (!Device.isDevice) {
    if (ask) throw new ReminderSetupError("Phone reminders need a real phone, not a simulator.");
    return null;
  }
  if (Platform.OS === "android")
    await Notifications.setNotificationChannelAsync("reminders", {
      name: "Appointment reminders",
      importance: Notifications.AndroidImportance.HIGH,
    });

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted" && ask) status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") {
    if (ask)
      throw new ReminderSetupError(
        "Notifications are off for Fade Society. Turn them on in your phone's settings, then try again.",
      );
    return null;
  }

  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) throw new ReminderSetupError("This version of the app can't send reminders.");
  return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
}

/**
 * Links this phone to the signed-in account. With ask, it asks for permission first and
 * explains any problem; without it, it only links when notifications are already allowed.
 * Returns whether the phone is linked.
 */
export async function linkThisPhone(
  repository: ReminderRepository,
  { ask }: { ask: boolean },
): Promise<boolean> {
  const platform = phonePlatform();
  const token = await getPushToken(ask);
  if (!platform || !token) return false;
  await repository.registerPushToken(token, platform);
  await AsyncStorage.setItem(TOKEN_KEY, token);
  return true;
}

/** Stops reminders for the signed-in account reaching this phone. Never throws. */
export async function unlinkThisPhone(repository: ReminderRepository): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return;
    await repository.unregisterPushToken(token);
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {
    // Signing out must still work offline; the sender drops tokens that stop working.
  }
}

const REMINDER_SCREENS = ["/bookings"];

/** Calls onOpen when someone taps a reminder, including one that launched the app. */
export function onReminderOpened(onOpen: (url: string) => void): () => void {
  if (!phonePlatform()) return () => undefined;
  const open = (response: Notifications.NotificationResponse | null) => {
    const url = response?.notification.request.content.data?.url;
    // Only screens a reminder should open; anything else in a notification is ignored.
    if (typeof url === "string" && REMINDER_SCREENS.includes(url)) onOpen(url);
  };
  open(Notifications.getLastNotificationResponse());
  const subscription = Notifications.addNotificationResponseReceivedListener(open);
  return () => subscription.remove();
}
