import type { WeeklyHours } from "./models";

/** One day as the hours screen shows it: open or not, its hours, and an optional break. */
export type DayPlan = {
  weekday: number;
  open: boolean;
  opens: string;
  closes: string;
  hasBreak: boolean;
  breakStarts: string;
  breakEnds: string;
};

/** Monday first, as most barbers think about their week. 0 = Sunday, as in the database. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export const GAP_CHOICES = [0, 5, 10, 15];

const DEFAULTS = { opens: "09:00", closes: "17:00", breakStarts: "12:00", breakEnds: "13:00" };

export function toDayPlans(hours: WeeklyHours[]): DayPlan[] {
  return WEEK_ORDER.map((weekday) => {
    const ranges = hours
      .filter((item) => item.weekday === weekday)
      .sort((left, right) => left.startsAt.localeCompare(right.startsAt));
    if (ranges.length === 0) return { weekday, open: false, hasBreak: false, ...DEFAULTS };
    const first = ranges[0];
    const last = ranges[ranges.length - 1];
    return {
      weekday,
      open: true,
      opens: first.startsAt,
      closes: last.endsAt,
      hasBreak: ranges.length > 1,
      breakStarts: ranges.length > 1 ? first.endsAt : DEFAULTS.breakStarts,
      breakEnds: ranges.length > 1 ? ranges[1].startsAt : DEFAULTS.breakEnds,
    };
  });
}

/** The hours to save, or a message saying which day needs fixing. */
export function toWeeklyHours(plans: DayPlan[]): { hours: WeeklyHours[] } | { error: string } {
  const hours: WeeklyHours[] = [];
  for (const plan of plans) {
    if (!plan.open) continue;
    const day = DAY_NAMES[plan.weekday];
    if (plan.opens >= plan.closes) return { error: `${day}: closing time must be after opening.` };
    if (!plan.hasBreak) {
      hours.push({ weekday: plan.weekday, startsAt: plan.opens, endsAt: plan.closes });
      continue;
    }
    if (
      plan.breakStarts <= plan.opens ||
      plan.breakEnds >= plan.closes ||
      plan.breakStarts >= plan.breakEnds
    )
      return { error: `${day}: the break must start and end inside your hours.` };
    hours.push({ weekday: plan.weekday, startsAt: plan.opens, endsAt: plan.breakStarts });
    hours.push({ weekday: plan.weekday, startsAt: plan.breakEnds, endsAt: plan.closes });
  }
  return { hours };
}

/** "HH:MM" to a Date today at that time, for the time pickers. */
export function timeToDate(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

export function dateToTime(value: Date) {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

/** "13:30" as "1:30 PM". */
export function formatClock(value: string) {
  return timeToDate(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** "2027-01-04" as a readable date, without moving it across midnight in any time zone. */
export function formatDay(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function dateToDay(value: Date) {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}
