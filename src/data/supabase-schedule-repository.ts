import type { WeeklySchedule } from "@/domain/models";
import type { ScheduleRepository } from "./repositories";
import { getSupabaseClient } from "./supabase-client";

type ScheduleRow = {
  time_zone: string | null;
  buffer_minutes: number | null;
  hours: { weekday: number; starts_at: string; ends_at: string }[] | null;
  days_off: string[] | null;
};

export type ScheduleClient = {
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: Error | null }>;
};

function mapSchedule(row: ScheduleRow | null): WeeklySchedule {
  return {
    timeZone: row?.time_zone ?? undefined,
    bufferMinutes: row?.buffer_minutes ?? 0,
    hours: (row?.hours ?? []).map((item) => ({
      weekday: item.weekday,
      startsAt: item.starts_at,
      endsAt: item.ends_at,
    })),
    daysOff: row?.days_off ?? [],
  };
}

export function createSupabaseScheduleRepository(
  client?: ScheduleClient | null,
): ScheduleRepository {
  const configuredClient =
    client === undefined ? (getSupabaseClient() as unknown as ScheduleClient | null) : client;
  async function call(name: string, args: Record<string, unknown>) {
    if (!configuredClient) throw new Error("Supabase is not configured");
    const result = await configuredClient.rpc(name, args);
    if (result.error) throw result.error;
    return result.data;
  }
  return {
    listOpenTimes: async (barberId, serviceId, ignoreBookingId) => {
      const rows = (await call("list_open_times", {
        p_barber_id: barberId,
        p_service_id: serviceId,
        ...(ignoreBookingId ? { p_ignore_booking_id: ignoreBookingId } : {}),
      })) as { starts_at: string }[] | null;
      // The database sends its own timestamp format; the app compares ISO strings.
      return (rows ?? []).map((row) => new Date(row.starts_at).toISOString());
    },
    getWeeklySchedule: async (barberId) =>
      mapSchedule((await call("get_weekly_schedule", { p_barber_id: barberId })) as ScheduleRow),
    setWeeklyHours: async (barberId, hours, bufferMinutes) =>
      mapSchedule(
        (await call("set_weekly_hours", {
          p_barber_id: barberId,
          p_hours: hours.map((item) => ({
            weekday: item.weekday,
            starts_at: item.startsAt,
            ends_at: item.endsAt,
          })),
          p_buffer_minutes: bufferMinutes,
        })) as ScheduleRow,
      ),
    setDayOff: async (barberId, day, off) =>
      mapSchedule(
        (await call("set_day_off", {
          p_barber_id: barberId,
          p_day: day,
          p_off: off,
        })) as ScheduleRow,
      ),
  };
}
