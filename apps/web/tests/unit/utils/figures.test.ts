import { expect, it } from "vitest";
import { isOverallStats, isSetStats } from "~/utils/figures";

const totals = { totalPlays: 1, totalSeconds: 2, countryCount: 3, isSampleData: false };
const set = {
  playCount: 1,
  totalSeconds: 2,
  avgSeconds: 2,
  countryCount: 1,
  firstPlay: 5,
  lastPlay: null,
  topCountries: ["gb"],
  weeklyPlays: [0, 1],
};

it("takes the figures the pages draw, and nothing else", () => {
  expect(isOverallStats(totals)).toBe(true);
  expect(isSetStats(set)).toBe(true);
  for (const wrong of [null, "x", [], {}, { ...totals, totalPlays: "1" }])
    expect(isOverallStats(wrong)).toBe(false);
  for (const wrong of [
    null,
    totals,
    { ...set, weeklyPlays: undefined },
    { ...set, topCountries: [1] },
    { ...set, lastPlay: "5" },
  ])
    expect(isSetStats(wrong)).toBe(false);
});
