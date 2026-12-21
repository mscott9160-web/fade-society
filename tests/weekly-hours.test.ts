import { describe, expect, it } from "vitest";
import {
  dateToDay,
  dateToTime,
  timeToDate,
  toDayPlans,
  toWeeklyHours,
  type DayPlan,
} from "../src/domain/weekly-hours";

const plan = (overrides: Partial<DayPlan>): DayPlan => ({
  weekday: 2,
  open: true,
  opens: "09:00",
  closes: "18:00",
  hasBreak: false,
  breakStarts: "12:00",
  breakEnds: "13:00",
  ...overrides,
});

describe("weekly hours form", () => {
  it("lists the week Monday first, closed days included", () => {
    const plans = toDayPlans([{ weekday: 2, startsAt: "09:00", endsAt: "18:00" }]);
    expect(plans.map((item) => item.weekday)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(plans.filter((item) => item.open).map((item) => item.weekday)).toEqual([2]);
  });

  it("reads two stretches on one day as hours with a break", () => {
    const [, tuesday] = toDayPlans([
      { weekday: 2, startsAt: "13:00", endsAt: "18:00" },
      { weekday: 2, startsAt: "09:00", endsAt: "12:00" },
    ]);
    expect(tuesday).toMatchObject({
      open: true,
      opens: "09:00",
      closes: "18:00",
      hasBreak: true,
      breakStarts: "12:00",
      breakEnds: "13:00",
    });
  });

  it("saves a break as two stretches and skips closed days", () => {
    expect(toWeeklyHours([plan({ hasBreak: true }), plan({ weekday: 3, open: false })])).toEqual({
      hours: [
        { weekday: 2, startsAt: "09:00", endsAt: "12:00" },
        { weekday: 2, startsAt: "13:00", endsAt: "18:00" },
      ],
    });
  });

  it("round-trips what it saves", () => {
    const plans = toDayPlans([]).map((item) =>
      item.weekday === 5 ? plan({ weekday: 5, hasBreak: true }) : item,
    );
    const saved = toWeeklyHours(plans);
    if (!("hours" in saved)) throw new Error(saved.error);
    expect(toDayPlans(saved.hours)).toEqual(plans);
  });

  it("names the day that needs fixing", () => {
    expect(toWeeklyHours([plan({ opens: "18:00", closes: "09:00" })])).toEqual({
      error: "Tuesday: closing time must be after opening.",
    });
    expect(
      toWeeklyHours([plan({ hasBreak: true, breakStarts: "08:00", breakEnds: "09:30" })]),
    ).toEqual({ error: "Tuesday: the break must start and end inside your hours." });
    expect(
      toWeeklyHours([plan({ hasBreak: true, breakStarts: "13:00", breakEnds: "12:00" })]),
    ).toMatchObject({ error: expect.stringContaining("break") });
  });

  it("converts picker values without shifting the time or the day", () => {
    expect(dateToTime(timeToDate("07:05"))).toBe("07:05");
    expect(dateToTime(timeToDate("23:45"))).toBe("23:45");
    expect(dateToDay(new Date(2027, 0, 4, 23, 30))).toBe("2027-01-04");
  });
});
