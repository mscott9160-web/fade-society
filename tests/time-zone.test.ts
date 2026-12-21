import { describe, expect, it } from "vitest";
import { formatBookingDate, getLocalDateKey, groupBookingTimes } from "../src/domain/date";
import { cleanTimeZone, fromWallClock, toWallClock, zoneLabel } from "../src/domain/time-zone";

// None of these zones share an offset, so at least one differs from the computer running the tests.
const instant = "2026-12-21T15:00:00.000Z";
const zones = [
  { zone: "America/Chicago", time: "9:00", day: "2026-11-21" },
  { zone: "Asia/Tokyo", time: "12:00", day: "2026-11-22" },
  { zone: "Asia/Kolkata", time: "8:30", day: "2026-11-21" },
];

describe("shop time zones", () => {
  it.each(zones)("shows the shop's own time in $zone", ({ zone, time, day }) => {
    expect(formatBookingDate(instant, zone)).toContain(time);
    expect(getLocalDateKey(instant, zone)).toBe(day);
    expect(groupBookingTimes([instant], zone)[0].times[0].label).toContain(time);
  });

  it("names the zone only when it differs from the device", () => {
    const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(zoneLabel(instant, device)).toBe("");
    expect(formatBookingDate(instant, device)).toBe(formatBookingDate(instant));
    const other = new Date(instant).getTimezoneOffset() === -540 ? "America/Chicago" : "Asia/Tokyo";
    expect(zoneLabel(instant, other)).not.toBe("");
    expect(formatBookingDate(instant, other)).toContain(zoneLabel(instant, other));
  });

  it("groups late appointments under the shop's day", () => {
    const groups = groupBookingTimes(
      ["2026-12-21T23:00:00.000Z", "2026-12-22T02:00:00.000Z"],
      "America/Los_Angeles",
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toContain("21");
  });

  it("turns a time entered for the shop into the right moment, in winter and summer", () => {
    expect(fromWallClock(new Date(2026, 11, 21, 9, 0), "America/Chicago").toISOString()).toBe(
      "2026-12-21T15:00:00.000Z",
    );
    expect(fromWallClock(new Date(2026, 6, 21, 9, 0), "America/Chicago").toISOString()).toBe(
      "2026-07-21T14:00:00.000Z",
    );
    // The morning the clocks go forward in the US.
    expect(fromWallClock(new Date(2027, 2, 14, 9, 0), "America/Chicago").toISOString()).toBe(
      "2027-03-14T14:00:00.000Z",
    );
  });

  it("converts to the shop's clock and back", () => {
    const wall = toWallClock(new Date(instant), "Asia/Tokyo");
    expect([wall.getDate(), wall.getHours(), wall.getMinutes()]).toEqual([22, 0, 0]);
    expect(fromWallClock(wall, "Asia/Tokyo").toISOString()).toBe(instant);
  });

  it("falls back to the device when the zone is unset or invalid", () => {
    expect(cleanTimeZone("America/Chicago")).toBe("America/Chicago");
    expect(cleanTimeZone("UTC")).toBeUndefined();
    expect(cleanTimeZone("Not/AZone")).toBeUndefined();
    expect(cleanTimeZone(null)).toBeUndefined();
    const wall = new Date(2026, 11, 21, 9, 0);
    expect(fromWallClock(wall).getTime()).toBe(wall.getTime());
  });
});
