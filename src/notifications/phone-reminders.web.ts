// Browsers get reminders by email only, so there is no phone to link.
import type { ReminderRepository } from "@/data/supabase-reminder-repository";

export type ReminderPermission = "granted" | "denied" | "undetermined" | "unsupported";

export class ReminderSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReminderSetupError";
  }
}

export function configureReminderDisplay() {}

export async function getReminderPermission(): Promise<ReminderPermission> {
  return "unsupported";
}

export async function linkThisPhone(
  _repository: ReminderRepository,
  _options: { ask: boolean },
): Promise<boolean> {
  return false;
}

export async function unlinkThisPhone(_repository: ReminderRepository): Promise<void> {}

export function onReminderOpened(_onOpen: (url: string) => void): () => void {
  return () => undefined;
}
