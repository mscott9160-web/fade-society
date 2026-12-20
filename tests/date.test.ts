import { describe, expect, it } from "vitest";
import {
  getLocalDateKey,
  getRelativeDateLabel,
  groupBookingTimes,
  makeDemoSlots,
  parseInputValue,
  toInputValue,
} from "../src/domain/date";

describe("groupBookingTimes", () => {
  it("groups and orders supplied timestamps", () => {
    const result = groupBookingTimes([
      "2026-08-27T15:00:00.000Z",
      "2026-08-26T09:00:00.000Z",
      "2026-08-27T10:00:00.000Z",
    ]);
    expect(result).toHaveLength(2);
    expect(result.flatMap((group) => group.times.map((time) => time.value))).toEqual([
      "2026-08-26T09:00:00.000Z",
      "2026-08-27T10:00:00.000Z",
      "2026-08-27T15:00:00.000Z",
    ]);
    expect(result[0].times[0].label).toBe(
      new Date("2026-08-26T09:00:00.000Z").toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      }),
    );
  });

  it("omits invalid timestamps safely", () => {
    expect(groupBookingTimes(["invalid", ""]).flatMap((group) => group.times)).toEqual([]);
  });
});

describe("provider schedule dates", () => {
  it("labels local calendar days relative to today", () => {
    const now = new Date(2026, 7, 24, 12);
    expect(getLocalDateKey(new Date(2026, 7, 24, 9))).toBe("2026-7-24");
    expect(getRelativeDateLabel(new Date(2026, 7, 24, 9), now)).toBe("Today");
    expect(getRelativeDateLabel(new Date(2026, 7, 25, 9), now)).toBe("Tomorrow");
  });
});

describe("demo slots", () => {
  it("offers only future times across today and tomorrow", () => {
    const hours = (now: Date) => makeDemoSlots(now).map((slot) => new Date(slot).getHours());
    expect(hours(new Date(2026, 7, 24, 8))).toEqual([9, 11, 13, 15, 17, 9, 11, 13, 15, 17]);
    expect(hours(new Date(2026, 7, 24, 13, 0))).toEqual([15, 17, 9, 11, 13, 15, 17]);
    expect(hours(new Date(2026, 7, 24, 18))).toEqual([9, 11, 13, 15, 17]);
  });
});

describe("web date and time inputs", () => {
  const base = new Date(2026, 0, 31, 14, 5);

  it("round-trips local dates and times", () => {
    expect(toInputValue(base, "date")).toBe("2026-01-31");
    expect(toInputValue(base, "time")).toBe("14:05");
    expect(parseInputValue("2026-02-03", "date", base)).toEqual(new Date(2026, 1, 3, 14, 5));
    expect(parseInputValue("09:30", "time", base)).toEqual(new Date(2026, 0, 31, 9, 30));
  });

  it("keeps the date while a year is being typed", () => {
    // Typing 2026 digit by digit passes through year 2. Browsers clear a date without four year digits.
    const partial = parseInputValue("0002-12-22", "date", new Date(2026, 11, 20, 12, 2));
    expect(toInputValue(partial!, "date")).toBe("0002-12-22");
  });

  it("ignores cleared inputs", () => {
    expect(parseInputValue("", "date", base)).toBeNull();
    expect(parseInputValue("", "time", base)).toBeNull();
  });
});
