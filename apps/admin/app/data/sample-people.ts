// Sample data for the People page, shown only where there is no D1 outside
// Cloudflare (local dev, the e2e server) and always labelled "sample data".
// Built for the period being viewed. Every figure is invented.
import { STATIC_MILESTONES } from "~/utils/milestones";
import { overviewPeriod } from "~/utils/period";
import type { People } from "./people";
import { spread } from "./sample-overview";

export function samplePeople(now: Date): People {
  const period = overviewPeriod(now);
  return {
    period: { startDay: period.startDay, endDay: period.endDay, days: period.days },
    installSteps: { offered: 96, notNow: 21, installed: 6 },
    visits: { visits: 350, daysRead: 28 },
    pushAsks: { asked: 9, yes: 5, notNow: 3 },
    pushDevices: { today: 17, earlier: 12 },
    appOpens: spread([20, 19, 24, 31, 29, 33, 52, 38]),
    milestones: [...STATIC_MILESTONES],
    isSampleData: true,
  };
}
