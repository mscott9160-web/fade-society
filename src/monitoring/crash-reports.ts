import Constants from "expo-constants";
import { Platform } from "react-native";

import { getDataMode, getSupabaseClient } from "@/data/supabase-client";

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<unknown>;

export type CrashReport = {
  message: string;
  stack?: string;
  screen?: string;
  fatal?: boolean;
};

/** Removes things that could identify someone: email addresses and long numbers (phones, cards). */
export function scrub(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
    .replace(/\+?\(?\d[\d\s().-]{6,}\d/g, "[number]");
}

function describe(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error)
    return { message: `${error.name}: ${error.message}`, stack: error.stack };
  if (typeof error === "string") return { message: error };
  try {
    return { message: JSON.stringify(error) ?? String(error) };
  } catch {
    return { message: String(error) };
  }
}

/** Sends crash reports, once per distinct error per app session. Never throws. */
export function createCrashReporter(rpc: Rpc | null, platform: string, appVersion?: string) {
  const sent = new Set<string>();
  return async function report(
    error: unknown,
    context: Omit<CrashReport, "message" | "stack"> = {},
  ) {
    if (!rpc || !["ios", "android", "web"].includes(platform)) return;
    const { message, stack } = describe(error);
    const key = `${message}|${context.screen ?? ""}`;
    if (sent.has(key) || sent.size >= 50) return;
    sent.add(key);
    try {
      await rpc("report_app_error", {
        p_message: scrub(message).slice(0, 500),
        p_platform: platform,
        p_stack: stack ? scrub(stack).slice(0, 4000) : null,
        p_screen: context.screen ? scrub(context.screen).slice(0, 200) : null,
        p_app_version: appVersion ?? null,
        p_fatal: context.fatal ?? false,
      });
    } catch {
      // A crash report that can't be sent is dropped; it must never cause another crash.
    }
  };
}

/** Reports an error to the team. Does nothing in demo mode. */
export const reportCrash = createCrashReporter(
  getDataMode() === "supabase"
    ? // The client is made on first use: making it while the app loads breaks the web build,
      // which renders pages where there is no browser window.
      (name, args) => {
        const client = getSupabaseClient();
        return client ? client.rpc(name, args) : Promise.resolve();
      }
    : null,
  Platform.OS,
  Constants.expoConfig?.version,
);

type GlobalHandler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtilsLike = {
  getGlobalHandler: () => GlobalHandler;
  setGlobalHandler: (handler: GlobalHandler) => void;
};

let installed = false;

/** Reports errors nothing else caught: on phones the global handler, on the web window events. */
export function installCrashHandlers(report = reportCrash) {
  if (installed) return;
  installed = true;
  const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils;
  if (errorUtils) {
    const previous = errorUtils.getGlobalHandler();
    errorUtils.setGlobalHandler((error, isFatal) => {
      void report(error, { fatal: Boolean(isFatal) });
      previous(error, isFatal);
    });
  }
  const target = globalThis as {
    addEventListener?: (type: string, listener: (event: unknown) => void) => void;
  };
  if (Platform.OS === "web" && typeof target.addEventListener === "function") {
    target.addEventListener(
      "error",
      (event) => void report((event as { error?: unknown }).error ?? event),
    );
    target.addEventListener(
      "unhandledrejection",
      (event) => void report((event as { reason?: unknown }).reason),
    );
  }
}
