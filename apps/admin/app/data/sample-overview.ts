// Sample data for the Overview, shown only where there is no D1 outside
// Cloudflare (local dev, the e2e server) and always labelled "sample data".
// Built for the period being viewed so the charts and the sentences agree
// whatever day it is run. Every figure is invented.
import { STATIC_MILESTONES } from "~/utils/milestones";
import { overviewPeriod } from "~/utils/period";
import type { Live } from "./live";
import type { Overview } from "./overview";

// How a week's total falls on its days, Monday to Sunday: more at the weekend.
const DAY_SHARE = [0.08, 0.07, 0.09, 0.12, 0.2, 0.26, 0.18];

/** Spreads eight weekly totals over 56 days; each week still adds up to its total. */
export function spread(weekly: number[]): number[] {
  return weekly.flatMap((total) => {
    const days = DAY_SHARE.map((share) => Math.floor(total * share));
    const rest = total - days.reduce((sum, value) => sum + value, 0);
    return days.map((value, index) => (index === 5 ? value + rest : value));
  });
}

const HOUR = 3600;

export function sampleOverview(now: Date): Overview {
  const period = overviewPeriod(now);
  const visits: (number | null)[] = spread([25, 31, 48, 95, 70, 88, 140, 52]);
  // Two days the archive did not cover, so the sample shows an incomplete week.
  visits[9] = null;
  visits[10] = null;
  return {
    period: { startDay: period.startDay, endDay: period.endDay, days: period.days },
    appOpens: spread([20, 19, 24, 31, 29, 33, 52, 38]),
    listening: {
      dailySeconds: spread([4.0, 2.6, 5.2, 6.8, 5.9, 6.4, 10.2, 8.6].map((h) => h * HOUR)),
      listensBefore: 31,
      listensLast: 52,
      countedSecondsLast: 31 * HOUR,
    },
    visits,
    // Counting has just started, as on the day the table got its first row.
    visitSources: {
      sources: [
        { label: "Instagram bio", count: 14 },
        { label: "Direct", count: 11 },
        { label: "WhatsApp community", count: 6 },
        { label: "Shared: copied link", count: 4 },
        { label: "Poster QR", count: 3 },
        { label: "a-long-referrer-host.example.com", count: 2 },
        { label: "Other", count: 1 },
      ],
      kind: "soFar",
      sinceDay: now.toISOString().slice(0, 10),
    },
    push: { today: 17, earlier: 12 },
    topSets: [
      { setId: "sample-1", artist: "hubey", title: "Form:at 002", seconds: 9.4 * HOUR },
      { setId: "sample-2", artist: "t.i.l.", title: "Form:at 002", seconds: 8.1 * HOUR },
      { setId: "sample-3", artist: "Unreal", title: "Form:at 003", seconds: 7.6 * HOUR },
      { setId: "sample-4", artist: "Brandon Lee Vear", title: "Form:at 002", seconds: 3.7 * HOUR },
      { setId: "sample-5", artist: "Julz Lever", title: "Form:at 002", seconds: 2.3 * HOUR },
    ],
    homeTaps: [
      { label: "Tickets", count: 64 },
      { label: "Listen", count: 51 },
      { label: "Instagram", count: 23 },
      { label: "Community", count: 17 },
      { label: "Your tickets", count: 9 },
    ],
    setActions: {
      counts: [
        { label: "Save a set", count: 22 },
        { label: "Share a set", count: 8 },
        { label: "Make a Story", count: 5 },
        { label: "Download or share a DJ Story", count: 4 },
      ],
      mostSavedSetId: "sample-1",
    },
    mostSavedSet: "hubey · Form:at 002",
    lastNight: {
      eventId: "format-004",
      title: "Form:at 004",
      paid: 131,
      checkedIn: 123,
      door: { cash: 30, card: 11 },
    },
    milestones: [...STATIC_MILESTONES],
    isSampleData: true,
  };
}

export function sampleLive(now: Date): Live {
  const readAt = now.getTime();
  return {
    readAt,
    now: { goingOn: 2, lastStoredAt: readAt - 60_000 },
    listening: {
      listens: { today: 6, week: 31 },
      seconds: { today: 2.4 * HOUR, week: 11.8 * HOUR },
    },
    arrivals: { today: 14, week: 52 },
    appOpens: { today: 9, week: 37 },
    setsToday: [
      { setId: "sample-6", name: "hubey · Form:at 004", seconds: 71 * 60 },
      { setId: "sample-7", name: "Julz Lever · Form:at 004", seconds: 52 * 60 },
      { setId: "sample-8", name: "Dzeko · Form:at 004", seconds: 21 * 60 },
    ],
    intakeProblems: 0,
  };
}
