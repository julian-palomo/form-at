import { describe, expect, it } from "vitest";
import { toListeningTimes } from "~/utils/listeningTimes";

const HOUR = 3_600_000;
// The whole hour an instant falls in, as the read returns it.
const hourOf = (iso: string) => Math.floor(Date.parse(iso) / HOUR);
const SAT = 5;
const SUN = 6;

describe("toListeningTimes", () => {
  it("reads a winter hour as the same hour in Glasgow", () => {
    const times = toListeningTimes([{ hour: hourOf("2026-12-12T21:30:00Z"), n: 3 }]);
    expect(times.byWeekday[SAT]).toBe(3);
    expect(times.byHour[21]).toBe(3);
    expect(times.listens).toBe(3);
  });

  it("reads a summer hour one hour ahead of UTC", () => {
    const times = toListeningTimes([{ hour: hourOf("2026-07-11T21:30:00Z"), n: 1 }]);
    expect(times.byWeekday[SAT]).toBe(1);
    expect(times.byHour[22]).toBe(1);
  });

  it("puts a listen just after midnight in Glasgow on the Glasgow day, at hour 0", () => {
    const times = toListeningTimes([{ hour: hourOf("2026-07-11T23:30:00Z"), n: 2 }]);
    expect(times.byWeekday[SUN]).toBe(2);
    expect(times.byWeekday[SAT]).toBe(0);
    expect(times.byHour[0]).toBe(2);
  });

  it("adds the counts of rows that fall on the same day or hour", () => {
    const times = toListeningTimes([
      { hour: hourOf("2026-12-12T21:00:00Z"), n: 3 },
      { hour: hourOf("2026-12-05T21:00:00Z"), n: 4 },
      { hour: hourOf("2026-12-12T09:00:00Z"), n: 1 },
    ]);
    expect(times.byWeekday[SAT]).toBe(8);
    expect(times.byHour[21]).toBe(7);
    expect(times.listens).toBe(8);
  });

  it("gives seven days and twenty-four hours of zeros for no rows", () => {
    const times = toListeningTimes([]);
    expect(times.byWeekday).toEqual(Array(7).fill(0));
    expect(times.byHour).toEqual(Array(24).fill(0));
    expect(times.listens).toBe(0);
  });
});
