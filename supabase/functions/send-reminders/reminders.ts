// Sends the appointment reminders that claim_due_reminders() hands out: a phone
// notification through Expo when the client has a phone signed up, otherwise an email
// when an email service is set up. Kept free of Deno so the unit tests can run it.

export type DueReminder = {
  booking_id: string;
  kind: "day_before" | "two_hours";
  customer_id: string;
  email: string | null;
  push_tokens: string[];
  service_name: string;
  barber_name: string;
  studio_name: string;
  starts_at: string;
  starts_local: string;
};

export type ReminderSettings = {
  expoAccessToken?: string;
  resendApiKey?: string;
  emailFrom?: string;
};

export type ReminderDeps = {
  claimDueReminders: () => Promise<DueReminder[]>;
  forgetPushTokens: (tokens: string[]) => Promise<void>;
  fetch: typeof fetch;
  settings: ReminderSettings;
};

export type ReminderSummary = {
  due: number;
  pushed: number;
  emailed: number;
  notSent: number;
};

export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
export const RESEND_URL = "https://api.resend.com/emails";
const EXPO_BATCH = 100;

export function reminderText(reminder: DueReminder): { title: string; body: string } {
  const what = `${reminder.service_name} with ${reminder.barber_name} at ${reminder.studio_name}`;
  if (reminder.kind === "two_hours")
    return {
      title: "Your cut is in 2 hours",
      body: `${what}, ${reminder.starts_local}.`,
    };
  return {
    title: "Appointment reminder",
    body: `${what}, ${reminder.starts_local}. Need to change it? Open Fade Society.`,
  };
}

type ExpoTicket = { status: "ok" | "error"; details?: { error?: string } };

async function sendPush(
  deps: ReminderDeps,
  reminders: DueReminder[],
): Promise<{ delivered: Set<string>; deadTokens: string[] }> {
  const messages = reminders.flatMap((reminder) => {
    const { title, body } = reminderText(reminder);
    return reminder.push_tokens.map((to) => ({
      key: reminder.booking_id + reminder.kind,
      message: {
        to,
        title,
        body,
        sound: "default",
        channelId: "reminders",
        data: { bookingId: reminder.booking_id, url: "/bookings" },
      },
    }));
  });

  const delivered = new Set<string>();
  const deadTokens: string[] = [];
  for (let start = 0; start < messages.length; start += EXPO_BATCH) {
    const batch = messages.slice(start, start + EXPO_BATCH);
    try {
      const response = await deps.fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          ...(deps.settings.expoAccessToken
            ? { authorization: `Bearer ${deps.settings.expoAccessToken}` }
            : {}),
        },
        body: JSON.stringify(batch.map((item) => item.message)),
      });
      if (!response.ok) continue;
      const tickets = ((await response.json()) as { data?: ExpoTicket[] }).data ?? [];
      tickets.forEach((ticket, index) => {
        const item = batch[index];
        if (!item) return;
        if (ticket.status === "ok") delivered.add(item.key);
        else if (ticket.details?.error === "DeviceNotRegistered") deadTokens.push(item.message.to);
      });
    } catch {
      // Expo could not be reached; these fall back to email below.
    }
  }
  return { delivered, deadTokens };
}

async function sendEmail(deps: ReminderDeps, reminder: DueReminder): Promise<boolean> {
  const { resendApiKey, emailFrom } = deps.settings;
  if (!resendApiKey || !emailFrom || !reminder.email) return false;
  const { title, body } = reminderText(reminder);
  try {
    const response = await deps.fetch(RESEND_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${resendApiKey}` },
      body: JSON.stringify({
        from: emailFrom,
        to: [reminder.email],
        subject: title,
        text: `${body}\n\nYou can turn reminders off in the app under Profile > Settings.`,
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function sendDueReminders(deps: ReminderDeps): Promise<ReminderSummary> {
  const due = await deps.claimDueReminders();
  const { delivered, deadTokens } = await sendPush(deps, due);
  if (deadTokens.length) await deps.forgetPushTokens(deadTokens);

  let emailed = 0;
  let notSent = 0;
  for (const reminder of due) {
    if (delivered.has(reminder.booking_id + reminder.kind)) continue;
    if (await sendEmail(deps, reminder)) emailed += 1;
    else notSent += 1;
  }
  return { due: due.length, pushed: delivered.size, emailed, notSent };
}

/** Only the scheduled job knows this secret, so no one else can trigger a run. */
export function isAuthorizedRun(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 32 || !authorization) return false;
  const expected = `Bearer ${secret}`;
  if (authorization.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1)
    difference |= authorization.charCodeAt(index) ^ expected.charCodeAt(index);
  return difference === 0;
}
