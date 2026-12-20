import { toWallClock, zoneLabel } from "./time-zone";

/** Shows the shop's time. Adds the zone, such as "CST", when the device is on a different time. */
export function formatBookingDate(startsAt: string, timeZone?: string) {
  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const text = date.toLocaleString(undefined, {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${text} ${zoneLabel(date, timeZone)}`.trim();
}

export function getLocalDateKey(startsAt: string | Date, timeZone?: string) {
  const date = toWallClock(new Date(startsAt), timeZone);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function getRelativeDateLabel(startsAt: string | Date, now = new Date()) {
  const date = startsAt instanceof Date ? startsAt : new Date(startsAt);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayOffset = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (dayOffset === 0) return "Today";
  if (dayOffset === 1) return "Tomorrow";
  return target.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

export type DateTimeGroup = {
  date: string;
  label: string;
  times: { value: string; label: string }[];
};

export function groupBookingTimes(startsAtValues: string[], timeZone?: string): DateTimeGroup[] {
  const groups = new Map<string, DateTimeGroup>();

  startsAtValues
    .map((value) => ({ value, date: new Date(value) }))
    .filter(({ date }) => !Number.isNaN(date.getTime()))
    .sort((left, right) => left.date.getTime() - right.date.getTime())
    .forEach(({ value, date }) => {
      const dateKey = getLocalDateKey(date, timeZone)!;
      let group = groups.get(dateKey);
      if (!group) {
        group = {
          date: dateKey,
          label: date.toLocaleDateString(undefined, {
            timeZone,
            weekday: "long",
            month: "short",
            day: "numeric",
          }),
          times: [],
        };
        groups.set(dateKey, group);
      }
      group.times.push({
        value,
        label: date.toLocaleTimeString(undefined, { timeZone, hour: "numeric", minute: "2-digit" }),
      });
    });

  return Array.from(groups.values());
}

export function makeDemoSlots(now = new Date()): string[] {
  return [0, 1]
    .flatMap((day) =>
      [9, 11, 13, 15, 17].map(
        (hour) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour),
      ),
    )
    .filter((slot) => slot > now)
    .map((slot) => slot.toISOString());
}

const pad = (value: number) => String(value).padStart(2, "0");

export function toInputValue(value: Date, mode: "date" | "time"): string {
  return mode === "date"
    ? `${String(value.getFullYear()).padStart(4, "0")}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
    : `${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

// Reads the parts as local time; new Date("2026-12-20") would mean midnight UTC.
export function parseInputValue(text: string, mode: "date" | "time", base: Date): Date | null {
  const match = (mode === "date" ? /^(\d{4})-(\d{2})-(\d{2})$/ : /^(\d{2}):(\d{2})/).exec(text);
  if (!match) return null;
  const [first, second, third] = match.slice(1).map(Number);
  const next = new Date(base);
  if (mode === "date") next.setFullYear(first, second - 1, third);
  else next.setHours(first, second, 0, 0);
  return next;
}
