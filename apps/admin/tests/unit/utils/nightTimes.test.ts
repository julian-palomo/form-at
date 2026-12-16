import { describe, expect, it } from "vitest";
import { nightWindow, toCameIn, toSoldDays } from "~/utils/nightTimes";

const at = (iso: string) => Date.parse(iso);
const order = (iso: string, quantity = 1, sortOrder = 1, pricePence = 800) => ({
  paidAt: at(iso),
  quantity,
  sortOrder,
  pricePence,
});

describe("toSoldDays", () => {
  it("counts tickets per day from the first paid order to the last day asked for, gaps as zero", () => {
    const sold = toSoldDays(
      [
        order("2026-11-10T10:00:00Z", 3),
        order("2026-11-12T09:00:00Z"),
        order("2026-11-10T20:00:00Z"),
      ],
      at("2026-11-14T12:00:00Z"),
    );
    expect(sold?.days).toEqual([
      { day: "2026-11-10", tickets: 4 },
      { day: "2026-11-11", tickets: 0 },
      { day: "2026-11-12", tickets: 1 },
      { day: "2026-11-13", tickets: 0 },
      { day: "2026-11-14", tickets: 0 },
    ]);
    expect(sold?.tickets).toBe(5);
  });

  it("puts an order on its day in Glasgow: the next day late on a summer evening, the same in winter", () => {
    const summer = toSoldDays([order("2026-06-10T23:30:00Z")], at("2026-06-11T12:00:00Z"));
    expect(summer?.days).toEqual([{ day: "2026-06-11", tickets: 1 }]);
    const winter = toSoldDays([order("2026-12-01T23:30:00Z")], at("2026-12-01T12:00:00Z"));
    expect(winter?.days).toEqual([{ day: "2026-12-01", tickets: 1 }]);
  });

  it("runs on to an order paid after the last day asked for", () => {
    const sold = toSoldDays([order("2026-12-06T00:30:00Z")], at("2026-12-05T12:00:00Z"));
    expect(sold?.days.map((d) => d.day)).toEqual(["2026-12-06"]);
  });

  it("marks the day each later tier got its first paid order, and never the first tier", () => {
    const sold = toSoldDays(
      [
        order("2026-11-10T10:00:00Z", 1, 1, 800),
        order("2026-11-12T10:00:00Z", 1, 2, 1000),
        order("2026-11-11T18:00:00Z", 2, 2, 1000),
        order("2026-11-13T10:00:00Z", 1, 3, 1250),
      ],
      at("2026-11-13T12:00:00Z"),
    );
    expect(sold?.marks).toEqual([
      { index: 1, label: "£10 opens" },
      { index: 3, label: "£12.50 opens" },
    ]);
  });

  it("has nothing to draw without a paid order", () => {
    expect(toSoldDays([], at("2026-11-13T12:00:00Z"))).toBeNull();
  });
});

describe("toCameIn", () => {
  it("counts people per half hour in Glasgow time from the first to the last, across midnight", () => {
    const cameIn = toCameIn([
      at("2026-12-05T23:40:00Z"),
      at("2026-12-05T23:59:59Z"),
      at("2026-12-06T00:00:00Z"),
      at("2026-12-06T01:10:00Z"),
    ]);
    expect(cameIn?.slots).toEqual([
      { start: "23:30", people: 2 },
      { start: "00:00", people: 1 },
      { start: "00:30", people: 0 },
      { start: "01:00", people: 1 },
    ]);
    expect(cameIn?.people).toBe(4);
  });

  it("reads the clock in summer time", () => {
    expect(toCameIn([at("2026-08-28T22:10:00Z")])?.slots).toEqual([{ start: "23:00", people: 1 }]);
  });

  it("has nothing to draw when nobody came in", () => {
    expect(toCameIn([])).toBeNull();
  });
});

describe("nightWindow", () => {
  it("runs from the start of the night's day to noon of the day after, in UTC", () => {
    expect(nightWindow("2026-12-05")).toEqual({
      fromMs: at("2026-12-05T00:00:00Z"),
      toMs: at("2026-12-06T12:00:00Z"),
    });
  });
});
