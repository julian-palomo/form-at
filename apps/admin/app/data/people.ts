// Read side of the People page: whether the app is installed, whether push
// is turned on, and whether the installed app is opened again. Read-only
// counts over `events`, `push_subscriptions` and the visits archive. The rows
// are anonymous, so every number is a count of times, never of people.
//
// Every read stands on its own, as on the Overview: a block that can't be
// read is null, never 0, and the rest still renders.
import { createServerFn } from "@tanstack/react-start";
import { assertAdminRole } from "~/utils/accessRole";
import type { Milestone } from "~/utils/milestones";
import { type Period, halves, overviewPeriod } from "~/utils/period";
import { fetchMilestones } from "./admin-stats";
import {
  MILESTONE_WINDOW_DAYS,
  type PushDevices,
  orNull,
  readDailyAppOpens,
  readEventCounts,
  readPushDevices,
  visitsForPeriod,
} from "./overview";
import { readRumHistory } from "./rum-history";
import { samplePeople } from "./sample-people";

/**
 * The ways installing is put in front of someone: an install button with the
 * browser's prompt behind it, the home button's how-to, and the Story gate.
 */
const INSTALL_OFFERS = [
  "install_prompt_shown",
  "install_cta_instructions_shown",
  "story_install_gate_shown",
] as const;
const INSTALL_NOT_NOW = "install_dismissed";
const INSTALL_DONE = "install_accepted";

const PUSH_ASKED = "notify_prompt_shown";
const PUSH_YES = "notify_accepted";
const PUSH_NOT_NOW = "notify_declined";

/**
 * Times over the last four weeks. They are not steps of one path: a not-now
 * is also stored by the save-a-set window, which is no offer, and an install
 * can come from the browser's own menu.
 */
export type InstallSteps = { offered: number; notNow: number; installed: number };
/** Times our own question about push was shown and answered, over the last four weeks. */
export type PushAsks = { asked: number; yes: number; notNow: number };
export type VisitsRead = {
  /** Visits on the days that were read; null when none of the 28 was. */
  visits: number | null;
  /** How many of the last four weeks' 28 days were read. */
  daysRead: number;
};

export type People = {
  period: Pick<Period, "startDay" | "endDay" | "days">;
  installSteps: InstallSteps | null;
  /** Null when the archive itself couldn't be read. */
  visits: VisitsRead | null;
  pushAsks: PushAsks | null;
  pushDevices: PushDevices | null;
  /** Opens of the installed app on each day of the period. */
  appOpens: number[] | null;
  milestones: Milestone[];
  isSampleData: boolean;
};

export async function readInstallSteps(db: D1Database, period: Period): Promise<InstallSteps> {
  const counts = await readEventCounts(
    db,
    [...INSTALL_OFFERS, INSTALL_NOT_NOW, INSTALL_DONE],
    period,
  );
  return {
    offered: INSTALL_OFFERS.reduce((total, type) => total + (counts.get(type) ?? 0), 0),
    notNow: counts.get(INSTALL_NOT_NOW) ?? 0,
    installed: counts.get(INSTALL_DONE) ?? 0,
  };
}

export async function readPushAsks(db: D1Database, period: Period): Promise<PushAsks> {
  const counts = await readEventCounts(db, [PUSH_ASKED, PUSH_YES, PUSH_NOT_NOW], period);
  return {
    asked: counts.get(PUSH_ASKED) ?? 0,
    yes: counts.get(PUSH_YES) ?? 0,
    notNow: counts.get(PUSH_NOT_NOW) ?? 0,
  };
}

/** The visits of the last four weeks of a period's daily series. A day not read is never a 0. */
export function visitsLastFour(daily: (number | null)[]): VisitsRead {
  const [, lastFour] = halves(daily);
  const read = lastFour.filter((value) => value !== null);
  return {
    visits: read.length === 0 ? null : read.reduce((total, value) => total + value, 0),
    daysRead: read.length,
  };
}

export async function readPeople(db: D1Database, now: Date): Promise<People> {
  const period = overviewPeriod(now);
  const [installSteps, visits, pushAsks, pushDevices, appOpens, milestones] = await Promise.all([
    orNull(() => readInstallSteps(db, period)),
    orNull(async () => visitsLastFour(visitsForPeriod(await readRumHistory(db, now), period))),
    orNull(() => readPushAsks(db, period)),
    orNull(() => readPushDevices(db, now)),
    orNull(() => readDailyAppOpens(db, period)),
    orNull(() => fetchMilestones(db, MILESTONE_WINDOW_DAYS)),
  ]);
  return {
    period: { startDay: period.startDay, endDay: period.endDay, days: period.days },
    installSteps,
    visits,
    pushAsks,
    pushDevices,
    appOpens,
    milestones: milestones ?? [],
    isSampleData: false,
  };
}

// With no D1 outside Cloudflare (local dev, e2e) the page shows sample data
// and says so; with a Cloudflare env and no D1 it is null, never a fake.
export const fetchPeople = createServerFn({ method: "GET" }).handler(
  async ({ context }): Promise<People | null> => {
    assertAdminRole(context);
    const cf = (context as unknown as Record<string, unknown>).cloudflare as
      | { env: { DB?: D1Database }; hasCloudflareEnv: boolean }
      | undefined;
    const now = new Date();
    const db = cf?.env?.DB;
    if (!db) return cf?.hasCloudflareEnv ? null : samplePeople(now);
    return readPeople(db, now);
  },
);
