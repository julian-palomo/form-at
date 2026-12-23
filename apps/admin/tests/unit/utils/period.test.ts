import { describe, expect, it } from "vitest";
import {
  fillDays,
  halves,
  liveBounds,
  overviewPeriod,
  sumIfComplete,
  sumRead,
  toWeeks,
} from "~/utils/period";

describe("overviewPeriod", () => {
  // Wednesday 16 December 2026.
  const period = overviewPeriod(new Date("2026-12-16T12:34:00Z"));

  it("covers the eight whole weeks before the current one, Monday to Sunday", () => {
    expect(period.startDay).toBe("2026-10-19");
    expect(period.endDay).toBe("2026-12-13");
    expect(period.days).toHaveLength(56);
    expect(period.days[0]).toBe("2026-10-19");
    expect(period.days[55]).toBe("2026-12-13");
    expect(new Date(`${period.startDay}T00:00:00Z`).getUTCDay()).toBe(1);
    expect(new Date(`${period.endDay}T00:00:00Z`).getUTCDay()).toBe(0);
  });

  it("leaves the current, unfinished week out", () => {
    expect(period.days).not.toContain("2026-12-14");
    expect(period.endMs).toBe(Date.parse("2026-12-14T00:00:00Z"));
  });

  it("gives the bounds in ms: the start, the middle and the end, which is excluded", () => {
    expect(period.startMs).toBe(Date.parse("2026-10-19T00:00:00Z"));
    expect(period.midMs).toBe(Date.parse("2026-11-16T00:00:00Z"));
    expect(period.midDay).toBe("2026-11-16");
  });

  it("ends on the Sunday a week back when today is a Sunday", () => {
    expect(overviewPeriod(new Date("2026-12-13T09:00:00Z")).endDay).toBe("2026-12-06");
  });

  it("ends yesterday when today is a Monday", () => {
    expect(overviewPeriod(new Date("2026-12-14T00:00:01Z")).endDay).toBe("2026-12-13");
  });
});

describe("fillDays", () => {
  const period = overviewPeriod(new Date("2026-12-16T12:00:00Z"));

  it("puts each row on its day and 0 on a day with no row", () => {
    const daily = fillDays(period, [
      { day: "2026-10-19", count: 3 },
      { day: "2026-12-13", count: 5 },
    ]);
    expect(daily).toHaveLength(56);
    expect(daily[0]).toBe(3);
    expect(daily[1]).toBe(0);
    expect(daily[55]).toBe(5);
  });

  it("ignores a row outside the period", () => {
    const daily = fillDays(period, [{ day: "2026-12-14", count: 9 }]);
    expect(daily.reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe("toWeeks", () => {
  it("sums each seven days", () => {
    const weeks = toWeeks(Array.from({ length: 14 }, (_, i) => (i < 7 ? 1 : 2)));
    expect(weeks).toEqual([
      { value: 7, daysRead: 7 },
      { value: 14, daysRead: 7 },
    ]);
  });

  it("sums the days that were read and says how many, for a week with a gap", () => {
    const weeks = toWeeks([4, null, 1, 0, 0, 0, 0]);
    expect(weeks).toEqual([{ value: 5, daysRead: 6 }]);
  });

  it("keeps a week with no day read as null, never 0", () => {
    const weeks = toWeeks([null, null, null, null, null, null, null]);
    expect(weeks).toEqual([{ value: null, daysRead: 0 }]);
  });
});

describe("halves and sums", () => {
  it("splits a series into the earlier half and the later half", () => {
    expect(halves([1, 2, 3, 4])).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it("sums a half only when every value was read", () => {
    expect(sumIfComplete([1, 2, 3])).toBe(6);
    expect(sumIfComplete([1, null, 3])).toBeNull();
  });

  it("sums what was read, and null when nothing was", () => {
    expect(sumRead([1, null, 3])).toBe(4);
    expect(sumRead([null, null])).toBeNull();
  });
});

describe("liveBounds", () => {
  it.each([
    ["a Monday as it starts", "2026-12-21T00:00:00Z", "2026-12-21", "2026-12-21"],
    ["a Sunday as it ends", "2026-12-27T23:59:59Z", "2026-12-27", "2026-12-21"],
    ["a week across the year", "2027-01-02T10:00:00Z", "2027-01-02", "2026-12-28"],
  ])("gives the day and its Monday on %s", (_name, now, day, monday) => {
    const { dayMs, weekMs } = liveBounds(new Date(now));
    expect(dayMs).toBe(Date.parse(day));
    expect(weekMs).toBe(Date.parse(monday));
  });
});
