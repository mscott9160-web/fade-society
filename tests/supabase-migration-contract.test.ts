import { describe, expect, it } from "vitest";

declare global {
  interface ImportMeta {
    glob: (
      pattern: string,
      options: { eager: boolean; query: string; import: string },
    ) => Record<string, string>;
  }
}

function migration(name: string) {
  const migrations = import.meta.glob("../supabase/migrations/*.sql", {
    eager: true,
    query: "?raw",
    import: "default",
  });
  const source = migrations[`../supabase/migrations/${name}`];
  if (!source) throw new Error(`Migration not found: ${name}`);
  return source;
}

describe("Supabase authorization and concurrency migration contracts", () => {
  it("prevents two active bookings from occupying one availability slot", () => {
    const sql = migration("0001_initial_schema.sql");
    expect(sql).toContain("create unique index bookings_one_active_per_slot");
    expect(sql).toContain("where status in ('pending', 'confirmed')");
  });

  it("makes booking retries actor-scoped and request-bound", () => {
    const sql = migration("0002_booking_rpc.sql");
    const schema = migration("0001_initial_schema.sql");
    expect(schema).toContain("unique (actor_id, idempotency_key)");
    expect(sql).toContain("existing_key.request_hash <> request_hash");
    expect(sql).toContain("current_user_id");
    expect(sql).toContain("for update");
  });

  it("restricts provider review to provider or explicit studio/admin scope", () => {
    const sql = migration("0011_provider_access_and_empty_threads.sql");
    expect(sql).toContain("membership_role in ('barber', 'owner', 'admin')");
    expect(sql).toContain("current_role <> 'admin'");
    expect(sql).toContain("target_booking.studio_id");
    expect(sql).toContain("Only pending bookings can be reviewed");
    expect(sql).toContain("p_status in ('completed', 'no_show')");
    expect(sql).toContain("target_booking.status <> 'confirmed'");
    expect(sql).toContain(
      "jsonb_build_object('previous_status', previous_status, 'status', p_status)",
    );
  });

  it("requires message membership, booking access, and idempotency hash equality", () => {
    const sql = migration("0009_booking_messaging_workflow.sql");
    const schema = migration("0005_messaging_rpc.sql");
    expect(sql).toContain("join public.conversation_members a");
    expect(sql).toContain("public.messaging_actor_can_access(c.id)");
    expect(sql).toContain("key.request_hash <> hash");
    expect(sql).toContain("Conversation access denied");
    expect(schema).toContain("primary key (actor_id, idempotency_key)");
  });

  it("makes conversation identity first-class for message writes and reads", () => {
    const sql = migration("0018_conversation_first_class_messaging.sql");
    expect(sql).toContain("conversation_id uuid");
    expect(sql).toContain("p_conversation_id uuid");
    expect(sql).toContain(
      "jsonb_build_object('conversation_id', p_conversation_id, 'body', p_body)",
    );
    expect(sql).toContain("public.messaging_actor_can_access(p_conversation_id)");
    expect(sql).toContain(
      "insert into public.conversation_read_state values (p_conversation_id, auth.uid(), now())",
    );
    expect(sql).toContain("revoke all on function public.send_message(uuid, text, text)");
  });

  it("keeps provider availability behind scoped, future-only RPCs", () => {
    const sql = migration("0014_provider_availability_slots.sql");
    expect(sql).toContain("create or replace function public.list_provider_availability");
    expect(sql).toContain("create or replace function public.add_provider_availability");
    expect(sql).toContain("create or replace function public.remove_provider_availability");
    expect(sql).toContain("membership_role in ('barber', 'owner', 'admin')");
    expect(sql).toContain("current_role <> 'admin'");
    expect(sql).toContain("p_starts_at <= now()");
    expect(sql).toContain("p_starts_at >= p_ends_at");
    expect(sql).toContain("for update");
    expect(sql).toContain("where availability_slot_id = target_slot.id");
    expect(sql).toContain("timestamptz");
    expect(sql).toContain("revoke all on function");
  });

  it("prevents overlapping availability and audits scoped schedule edits", () => {
    const sql = migration("0020_schedule_based_availability.sql");
    expect(sql).toContain("create extension if not exists btree_gist");
    expect(sql).toContain("availability_slots_no_overlap");
    expect(sql).toContain("tstzrange(starts_at, ends_at, '[)') with &&");
    expect(sql).toContain("current_role = 'barber' and p_barber_id = current_user_id");
    expect(sql).toContain("target_slot.barber_id = current_user_id");
    expect(sql).toContain("current_role in ('owner', 'admin')");
    expect(sql).toContain("provider_availability_added");
    expect(sql).toContain("provider_availability_removed");
    expect(sql).toContain("target_slot.available");
    expect(sql).toContain("where availability_slot_id = target_slot.id");
  });

  it("keeps customer booking changes owned, policy-bound, audited, and slot-safe", () => {
    const sql = migration("0015_customer_booking_changes.sql");
    expect(sql).toContain("create or replace function public.cancel_my_booking");
    expect(sql).toContain("create or replace function public.reschedule_my_booking");
    expect(sql).toContain("target_booking.customer_id <> current_user_id");
    expect(sql).toContain("target_booking.status not in ('pending', 'confirmed')");
    expect(sql).toContain("interval '24 hours'");
    expect(sql).toContain("for update");
    expect(sql).toContain("update public.availability_slots set available = true");
    expect(sql).toContain("booking_cancelled");
    expect(sql).toContain("booking_rescheduled");
    expect(sql).toContain("revoke all on function");
  });

  it("defines explicit provider-scoped booking read RPCs and active membership checks", () => {
    const sql = migration("0016_provider_booking_read_model.sql");
    expect(sql).toContain("add column if not exists active boolean not null default true");
    expect(sql).toContain("create or replace function public.list_provider_bookings()");
    expect(sql).toContain("create or replace function public.get_provider_booking");
    expect(sql).toContain("actor.role = 'barber' and booking.barber_id = auth.uid()");
    expect(sql).toContain("actor.role in ('owner', 'admin')");
    expect(sql).toContain("membership.active");
    expect(sql).toContain("membership.membership_role in ('owner', 'admin')");
    expect(sql).toContain("revoke all on function public.list_provider_bookings()");
    expect(sql).toContain(
      "grant execute on function public.get_provider_booking(uuid) to authenticated",
    );
  });

  it("makes provider status transitions scoped, retry-safe, terminal-safe, and audited", () => {
    const sql = migration("0017_safe_provider_status_transitions.sql");
    expect(sql).toContain("create or replace function public.update_booking_status");
    expect(sql).toContain("current_role = 'barber' and target_booking.barber_id = current_user_id");
    expect(sql).toContain("current_role in ('owner', 'admin')");
    expect(sql).toContain("membership.active");
    expect(sql).toContain("membership.membership_role in ('owner', 'admin')");
    expect(sql).toContain("for update");
    expect(sql).toContain("if target_booking.status = p_status then");
    expect(sql).toContain("return next target_booking;");
    expect(sql).toContain("Only pending bookings can be reviewed");
    expect(sql).toContain("Only confirmed bookings can be completed or marked no-show");
    expect(sql).toContain(
      "jsonb_build_object('previous_status', previous_status, 'status', target_booking.status)",
    );
    expect(sql).toContain(
      "revoke all on function public.update_booking_status(uuid, public.booking_status) from public",
    );
  });

  it("scopes direct message reads to the message's own conversation", () => {
    const sql = migration("0021_fix_message_read_policy.sql");
    expect(sql).toContain("drop policy if exists messages_read_member on public.messages");
    expect(sql).toContain("member.conversation_id = messages.conversation_id");
    expect(sql).toContain("member.user_id = auth.uid()");
  });

  it("rejects past bookings after replaying an idempotent retry", () => {
    const sql = migration("0022_reject_past_bookings.sql");
    expect(sql).toContain("set search_path = public, extensions, pg_temp");
    expect(sql).toContain("p_starts_at <= now()");
    expect(sql.indexOf("existing_key.booking_id is not null")).toBeLessThan(
      sql.indexOf("p_starts_at <= now()"),
    );
  });

  it("never compares the reserved word current_role in the latest provider functions", () => {
    const sql = migration("0023_provider_review_and_schedule_fixes.sql").replace(/--.*$/gm, "");
    expect(sql).not.toContain("current_role");
    for (const name of [
      "update_booking_status",
      "add_provider_availability",
      "remove_provider_availability",
      "list_provider_availability",
    ])
      expect(sql).toContain(`function public.${name}(`);
  });
});
