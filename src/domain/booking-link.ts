import { Platform } from "react-native";
import * as Linking from "expo-linking";

/** Same rules as the database (update 0027): 3 to 30 characters, a-z, 0-9 and single hyphens. */
export const HANDLE_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function normalizeHandle(input: string) {
  return input.trim().toLowerCase();
}

/** A message saying what is wrong with a link name, or null when it is fine. */
export function checkHandle(input: string): string | null {
  const handle = normalizeHandle(input);
  if (handle.length < 3 || handle.length > 30) return "Your link name must be 3 to 30 characters.";
  if (!HANDLE_PATTERN.test(handle))
    return "Use only letters, numbers and single hyphens, starting and ending with a letter or number.";
  return null;
}

/**
 * The address a barber shares. On the web it uses the site's own address. In the phone app it
 * uses EXPO_PUBLIC_WEB_URL (the public web address, once there is one), or else an app link
 * that opens Fade Society on phones that have it installed.
 */
export function bookingLinkUrl(handle: string, webOrigin = currentWebOrigin()) {
  const path = `/b/${handle}`;
  const base = webOrigin ?? process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/+$/, "");
  return base ? `${base}${path}` : Linking.createURL(path);
}

function currentWebOrigin() {
  if (Platform.OS !== "web" || typeof window === "undefined") return undefined;
  return window.location.origin;
}
