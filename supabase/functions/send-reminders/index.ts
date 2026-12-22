// Entry point Supabase runs. The scheduled job in supabase/snippets/reminder-schedule.sql
// calls it every 15 minutes with REMINDER_CRON_SECRET.
// @ts-expect-error Deno, which runs this file, needs the .ts ending.
import { isAuthorizedRun, sendDueReminders, type DueReminder } from "./reminders.ts";

declare const Deno: {
  env: { get: (name: string) => string | undefined };
  serve: (handler: (request: Request) => Promise<Response>) => void;
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

Deno.serve(async (request) => {
  if (request.method !== "POST") return json(405, { error: "Use POST" });
  if (!isAuthorizedRun(request.headers.get("authorization"), Deno.env.get("REMINDER_CRON_SECRET")))
    return json(401, { error: "Not allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json(500, { error: "Supabase settings are missing" });

  const rpc = async (name: string, args: Record<string, unknown>) => {
    const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: key, authorization: `Bearer ${key}` },
      body: JSON.stringify(args),
    });
    if (!response.ok) throw new Error(`${name} failed with ${response.status}`);
    return response.json();
  };

  try {
    const summary = await sendDueReminders({
      claimDueReminders: async () => (await rpc("claim_due_reminders", {})) as DueReminder[],
      forgetPushTokens: async (tokens) => {
        await rpc("forget_push_tokens", { p_tokens: tokens });
      },
      fetch,
      settings: {
        expoAccessToken: Deno.env.get("EXPO_ACCESS_TOKEN"),
        resendApiKey: Deno.env.get("RESEND_API_KEY"),
        emailFrom: Deno.env.get("REMINDER_EMAIL_FROM"),
      },
    });
    return json(200, summary);
  } catch (error) {
    return json(500, { error: error instanceof Error ? error.message : "Reminders failed" });
  }
});
