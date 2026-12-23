// Sample data for the Music page, shown only where there is no D1 outside
// Cloudflare (local dev, the e2e server) and always labelled "sample data".
// Built for the period being viewed. Every figure is invented.
import { STATIC_MILESTONES } from "~/utils/milestones";
import { overviewPeriod } from "~/utils/period";
import type { Music } from "./music";
import { spread } from "./sample-overview";

const HOUR = 3600;

export function sampleMusic(now: Date): Music {
  const period = overviewPeriod(now);
  return {
    period: { startDay: period.startDay, endDay: period.endDay, days: period.days },
    listening: {
      dailySeconds: spread([4.0, 2.6, 5.2, 6.8, 5.9, 6.4, 10.2, 8.6].map((h) => h * HOUR)),
      listensBefore: 31,
      listensLast: 52,
      countedSecondsLast: 31 * HOUR,
    },
    savedShare: { fromSaved: 14, notFromSaved: 34, unknown: 4 },
    setRows: [
      {
        setId: "s1",
        name: "hubey · Form:at 002",
        seconds: 9.4 * HOUR,
        listens: 16,
        reach: 0.38,
        saves: 9,
      },
      {
        setId: "s2",
        name: "t.i.l. · Form:at 002",
        seconds: 8.1 * HOUR,
        listens: 13,
        reach: 0.82,
        saves: 7,
      },
      {
        setId: "s3",
        name: "Unreal · Form:at 003",
        seconds: 7.6 * HOUR,
        listens: 14,
        reach: 0.44,
        saves: 4,
      },
      {
        setId: "s4",
        name: "Brandon Lee Vear · Form:at 002",
        seconds: 3.7 * HOUR,
        listens: 6,
        reach: 0.3,
        saves: 2,
      },
      {
        setId: "s5",
        name: "Julz Lever · Form:at 002",
        seconds: 2.3 * HOUR,
        listens: 3,
        reach: 0.46,
        saves: 0,
      },
      { setId: "s6", name: "Dzeko · Form:at 004", seconds: 0, listens: 0, reach: null, saves: 0 },
    ],
    countries: [
      { label: "United Kingdom", seconds: 22 * HOUR },
      { label: "Spain", seconds: 5.6 * HOUR },
      { label: "Lithuania", seconds: 1.9 * HOUR },
      { label: "Elsewhere", seconds: 1.1 * HOUR },
      { label: "Unknown", seconds: 0.5 * HOUR },
    ],
    tapPlaces: {
      shares: { card: 14, "set-page": 5, player: 3 },
      saves: { card: 2, "set-page": 7, player: 1 },
    },
    curves: [
      {
        setId: "s1",
        name: "hubey · Form:at 002",
        listens: 24,
        points: [1, 0.83, 0.71, 0.58, 0.5, 0.42, 0.38, 0.29, 0.25, 0.21, 0.17],
      },
      { setId: "s2", name: "t.i.l. · Form:at 002", listens: 7, points: null },
      { setId: "s3", name: "Unreal · Form:at 003", listens: 3, points: null },
    ],
    // Both add up to the 83 listens of the eight weeks above.
    listeningTimes: {
      byWeekday: [7, 6, 8, 9, 13, 18, 22],
      byHour: [6, 4, 2, 1, 0, 0, 0, 1, 2, 3, 3, 2, 3, 3, 2, 3, 4, 5, 6, 7, 8, 9, 6, 3],
      listens: 83,
    },
    milestones: [...STATIC_MILESTONES],
    isSampleData: true,
  };
}
