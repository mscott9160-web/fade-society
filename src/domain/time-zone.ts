/**
 * Appointments happen at the shop, so they are shown and entered in the shop's time zone.
 * Every function falls back to the device's time zone when the shop's is not known.
 */

/** "UTC" is the database default, so it means nobody has set the shop's time zone. */
export function cleanTimeZone(value: string | null | undefined): string | undefined {
  if (!value || value === "UTC") return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return undefined;
  }
}

/** A Date whose local fields (getHours and so on) read as the clock on the shop's wall. */
export function toWallClock(date: Date, timeZone?: string): Date {
  if (!timeZone || Number.isNaN(date.getTime())) return new Date(date);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  })
    .format(date)
    .match(/\d+/g)!
    .map(Number);
  const [month, day, year, hour, minute, second] = parts;
  // Some engines write midnight as 24.
  return new Date(year, month - 1, day, hour % 24, minute, second);
}

const asUtc = (wall: Date) =>
  Date.UTC(
    wall.getFullYear(),
    wall.getMonth(),
    wall.getDate(),
    wall.getHours(),
    wall.getMinutes(),
    wall.getSeconds(),
  );

/** The real moment at which the shop's clock shows the given local fields. */
export function fromWallClock(wall: Date, timeZone?: string): Date {
  if (!timeZone) return new Date(wall);
  const target = asUtc(wall);
  const offsetAt = (time: number) => asUtc(toWallClock(new Date(time), timeZone)) - time;
  // The second pass corrects times close to a clock change.
  const guess = target - offsetAt(target);
  return new Date(target - offsetAt(guess));
}

/** A short zone name such as "CST", or "" when the shop's clock matches the device's. */
export function zoneLabel(startsAt: string | Date, timeZone?: string): string {
  const date = new Date(startsAt);
  if (!timeZone || Number.isNaN(date.getTime())) return "";
  const wall = toWallClock(date, timeZone);
  if (asUtc(wall) === asUtc(date)) return "";
  const text = (timeZoneName?: "short") =>
    date.toLocaleTimeString("en-US", { timeZone, hour: "numeric", timeZoneName });
  return text("short").replace(text(), "").trim();
}
