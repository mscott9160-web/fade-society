-- Run once in the online project's SQL editor, after update 0028 and after deploying the
-- send-reminders function (see docs/reminders.md). It calls the function every 15 minutes.
--
-- Replace the two values in angle brackets first. Keep the secret out of git: it must match
-- the REMINDER_CRON_SECRET function secret.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/send-reminders', 'reminders_url');
select vault.create_secret('<the same long random value as REMINDER_CRON_SECRET>', 'reminders_secret');

select cron.schedule(
  'send-appointment-reminders',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_url'),
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);

-- To stop reminders: select cron.unschedule('send-appointment-reminders');
