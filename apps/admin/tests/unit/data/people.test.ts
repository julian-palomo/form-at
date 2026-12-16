import { describe, expect, it } from "vitest";
import { visitsLastFour } from "~/data/people";

const days = (earlier: (number | null)[], later: (number | null)[]) => [...earlier, ...later];
const filled = (value: number | null) => Array.from({ length: 28 }, () => value);

describe("visitsLastFour", () => {
  it("sums the last four weeks and ignores the four before", () => {
    expect(visitsLastFour(days(filled(100), filled(2)))).toEqual({ visits: 56, daysRead: 28 });
  });

  it("sums the days that were read and says how many they were", () => {
    const later = filled(3);
    later[0] = null;
    later[5] = null;
    expect(visitsLastFour(days(filled(1), later))).toEqual({ visits: 78, daysRead: 26 });
  });

  it("is not read, never zero, when no day of the last four weeks was", () => {
    expect(visitsLastFour(days(filled(9), filled(null)))).toEqual({ visits: null, daysRead: 0 });
  });

  it("reads zero visits as zero", () => {
    expect(visitsLastFour(days(filled(null), filled(0)))).toEqual({ visits: 0, daysRead: 28 });
  });
});
