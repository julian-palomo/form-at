// What the Overview page (`routes/dashboard.tsx`) reads. Each block of the
// page has its own read here, taking the database and the period, so a fake
// D1 can test it and assert the window it asked for: every query binds its
// bounds, none computes "now" in SQL.
//
// A block that can't be read is null, never 0 and never an empty list: the
// page says "couldn't read it" for that block and renders the rest.
import { events, type Event, getEvent } from "@form-at/data/events";
import { getSet } from "@form-at/data/sets";
import { createServerFn } from "@tanstack/react-start";
import { assertAdminRole } from "~/utils/accessRole";
import { latestEndedNight } from "~/utils/doorNight";
import type { Milestone } from "~/utils/milestones";
import { type Period, fillDays, overviewPeriod } from "~/utils/period";
import {
  type SourceCount,
  type SourcesKind,
  sourcesWindow,
  toSourceList,
} from "~/utils/visitSources";
import { DISTINCT_PLAYS, fetchMilestones } from "./admin-stats";
import { readDoorSummary } from "./door-sales";
import { type RumHistory, readRumHistory } from "./rum-history";
import { sampleOverview } from "./sample-overview";

const DAY_MS = 86_400_000;
/** How far back the push tile compares against. */
const PUSH_COMPARE_DAYS = 28;
/** Milestones are read over a window wide enough for the period plus the current week. */
export const MILESTONE_WINDOW_DAYS = 70;

export type Listening = {
  /** Seconds listened on each day of the period. */
  dailySeconds: number[];
  /** Distinct listens in the four weeks before, and in the last four. */
  listensBefore: number;
  listensLast: number;
};

export type TopSet = { setId: string; title: string; artist: string; seconds: number };
export type LabelledCount = { label: string; count: number };
export type SetActions = { counts: LabelledCount[]; mostSavedSetId: string | null };
export type PushDevices = { today: number; earlier: number };
export type LastNight = {
  eventId: string;
  /** Tickets of paid orders. */
  paid: number;
  /** Of those, the ones let in at the door. */
  checkedIn: number;
  /** People who paid at the door; null when the night has no door numbers. */
  door: { cash: number; card: number } | null;
};

export type VisitSources = {
  /** Where arrivals came from, most first. */
  sources: SourceCount[];
  kind: SourcesKind;
  /** The day of the first stored arrival; null while nothing is stored. */
  sinceDay: string | null;
};

export type Overview = {
  period: Pick<Period, "startDay" | "endDay" | "days">;
  /** Opens of the installed app on each day of the period. */
  appOpens: number[] | null;
  listening: Listening | null;
  /** Visits on each day of the period; a day the archive didn't cover is null. */
  visits: (number | null)[] | null;
  visitSources: VisitSources | null;
  push: PushDevices | null;
  topSets: TopSet[] | null;
  homeTaps: LabelledCount[] | null;
  setActions: SetActions | null;
  /** The most saved set's name, for the sentence; null when none or unknown. */
  mostSavedSet: string | null;
  /** The latest night that has ended; undefined while none has, null when
   *  its numbers couldn't be read. */
  lastNight?: (LastNight & { title: string }) | null;
  milestones: Milestone[];
  isSampleData: boolean;
};

type DayCount = { day: string; count: number };

export async function readDailyAppOpens(db: D1Database, period: Period): Promise<number[]> {
  const rows = await db
    .prepare(
      `SELECT DATE(created_at/1000, 'unixepoch') AS day, COUNT(*) AS count
       FROM events
       WHERE event_type = 'app_launch' AND created_at >= ? AND created_at < ?
       GROUP BY day`,
    )
    .bind(period.startMs, period.endMs)
    .all<DayCount>();
  return fillDays(period, rows.results);
}

export async function readDailyListening(db: D1Database, period: Period): Promise<Listening> {
  const [daily, byHalf] = await Promise.all([
    db
      .prepare(
        `SELECT DATE(started_at/1000, 'unixepoch') AS day, SUM(listened_seconds) AS count
         FROM plays
         WHERE started_at >= ? AND started_at < ?
         GROUP BY day`,
      )
      .bind(period.startMs, period.endMs)
      .all<DayCount>(),
    // A listen is one play session, however many segments it was stored as:
    // the same expression every play count in admin-stats.ts uses.
    db
      .prepare(
        `SELECT CASE WHEN started_at >= ? THEN 1 ELSE 0 END AS half, ${DISTINCT_PLAYS} AS listens
         FROM plays
         WHERE started_at >= ? AND started_at < ?
         GROUP BY half`,
      )
      .bind(period.midMs, period.startMs, period.endMs)
      .all<{ half: number; listens: number }>(),
  ]);
  const listensIn = (half: number) => byHalf.results.find((row) => row.half === half)?.listens ?? 0;
  return {
    dailySeconds: fillDays(period, daily.results),
    listensBefore: listensIn(0),
    listensLast: listensIn(1),
  };
}

export async function readTopSets(db: D1Database, period: Period): Promise<TopSet[]> {
  const rows = await db
    .prepare(
      `SELECT set_id, MAX(set_title) AS set_title, MAX(set_artist) AS set_artist,
              SUM(listened_seconds) AS seconds
       FROM plays
       WHERE started_at >= ? AND started_at < ?
       GROUP BY set_id
       ORDER BY seconds DESC
       LIMIT 5`,
    )
    .bind(period.midMs, period.endMs)
    .all<{ set_id: string; set_title: string; set_artist: string; seconds: number }>();
  return rows.results.map((row) => {
    const set = getSet(row.set_id);
    return {
      setId: row.set_id,
      title: set?.title ?? row.set_title,
      artist: set?.artist ?? row.set_artist,
      seconds: row.seconds,
    };
  });
}

// The home page's buttons, by the event each one sends.
const HOME_TAPS = [
  ["home_tickets_click", "Tickets"],
  ["home_play_click", "Listen"],
  ["home_instagram_click", "Instagram"],
  ["home_community_click", "Community"],
  ["home_your_tickets_click", "Your tickets"],
] as const;

// What a person can do with a set, by the events that record it. A DJ Story
// is counted when it leaves the app, by download or by share.
const SET_ACTIONS = [
  ["Save a set", ["save_click"]],
  ["Share a set", ["share_click"]],
  ["Make a Story", ["story_video_created"]],
  ["Download or share a DJ Story", ["dj_story_downloaded", "dj_story_shared"]],
] as const;

/**
 * How many times each of the given events was stored in the last four weeks.
 * The types are written into the statement, so pass constants only, never input.
 */
export async function readEventCounts(
  db: D1Database,
  eventTypes: readonly string[],
  period: Period,
): Promise<Map<string, number>> {
  // The types are the callers' own constants, so they are written into the
  // statement; the window is bound.
  const list = eventTypes.map((type) => `'${type}'`).join(", ");
  const rows = await db
    .prepare(
      `SELECT event_type, COUNT(*) AS n FROM events
       WHERE event_type IN (${list}) AND created_at >= ? AND created_at < ?
       GROUP BY event_type`,
    )
    .bind(period.midMs, period.endMs)
    .all<{ event_type: string; n: number }>();
  return new Map(rows.results.map((row) => [row.event_type, row.n]));
}

/** Taps on each home button over the last four weeks, most tapped first. */
export async function readHomeTaps(db: D1Database, period: Period): Promise<LabelledCount[]> {
  const counts = await readEventCounts(
    db,
    HOME_TAPS.map(([type]) => type),
    period,
  );
  return HOME_TAPS.map(([type, label]) => ({ label, count: counts.get(type) ?? 0 })).sort(
    (a, b) => b.count - a.count,
  );
}

/** What people did with sets over the last four weeks, and the set saved most. */
export async function readSetActions(db: D1Database, period: Period): Promise<SetActions> {
  const [counts, mostSaved] = await Promise.all([
    readEventCounts(
      db,
      SET_ACTIONS.flatMap(([, types]) => types),
      period,
    ),
    db
      .prepare(
        `SELECT set_id, COUNT(*) AS n FROM events
         WHERE event_type = 'save_click' AND set_id IS NOT NULL
           AND created_at >= ? AND created_at < ?
         GROUP BY set_id
         ORDER BY n DESC
         LIMIT 1`,
      )
      .bind(period.midMs, period.endMs)
      .first<{ set_id: string; n: number }>(),
  ]);
  return {
    counts: SET_ACTIONS.map(([label, types]) => ({
      label,
      count: types.reduce((total, type) => total + (counts.get(type) ?? 0), 0),
    })),
    mostSavedSetId: mostSaved?.set_id ?? null,
  };
}

/**
 * Devices subscribed to push today, and those of them already subscribed 28
 * days ago. A device that unsubscribed since is gone from the table, so
 * `earlier` can only undercount what the number was then.
 */
export async function readPushDevices(db: D1Database, now: Date): Promise<PushDevices> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS today,
              COALESCE(SUM(CASE WHEN created_at < ? THEN 1 ELSE 0 END), 0) AS earlier
       FROM push_subscriptions`,
    )
    .bind(now.getTime() - PUSH_COMPARE_DAYS * DAY_MS)
    .first<{ today: number; earlier: number }>();
  // A COUNT always answers one row; none means the read failed, not zero devices.
  if (!row) throw new Error("push_subscriptions count returned no row");
  return { today: row.today, earlier: row.earlier };
}

/** How a night went at the door, as counts: no name or email is selected. */
export async function readLastNight(db: D1Database, eventId: string): Promise<LastNight> {
  const [tickets, door] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS paid,
                COALESCE(SUM(CASE WHEN t.checked_in_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS checked_in
         FROM tickets t
         JOIN ticket_orders o ON o.id = t.order_id
         WHERE o.event_id = ? AND o.status = 'paid'`,
      )
      .bind(eventId)
      .first<{ paid: number; checked_in: number }>(),
    readDoorSummary(db, eventId),
  ]);
  // A COUNT always answers one row; none means the read failed, not zero tickets.
  if (!tickets) throw new Error("tickets count returned no row");
  return {
    eventId,
    paid: tickets.paid,
    checkedIn: tickets.checked_in,
    door: door ? { cash: door.cash, card: door.card } : null,
  };
}

/**
 * The archive's visits on each day of the period. A day the archive marks
 * uncovered stays null, and so does a day it has no entry for at all (before
 * its first capture): neither is ever a 0.
 */
export function visitsForPeriod(history: RumHistory, period: Period): (number | null)[] {
  const byDay = new Map(history.days.map((day) => [day.day, day.visits]));
  return period.days.map((day) => byDay.get(day) ?? null);
}

/**
 * Where arrivals came from, over the window `sourcesWindow` gives for when
 * counting started. `created_at` is the hour an arrival was stored, so the
 * bounds compare whole hours.
 */
export async function readVisitSources(
  db: D1Database,
  period: Period,
  now: Date,
): Promise<VisitSources> {
  const first = await db
    .prepare("SELECT MIN(created_at) AS first FROM visit_sources")
    .first<{ first: number | null }>();
  // An aggregate always answers one row, with NULL for an empty table; no
  // row means the read failed, not that nothing arrived.
  if (!first) throw new Error("visit_sources first arrival returned no row");
  const window = sourcesWindow(period, first.first, now.getTime());
  const rows = await db
    .prepare(
      `SELECT ref, referrer_host, COUNT(*) AS n FROM visit_sources
       WHERE created_at >= ? AND created_at < ?
       GROUP BY ref, referrer_host`,
    )
    .bind(window.fromMs, window.toMs)
    .all<{ ref: string | null; referrer_host: string | null; n: number }>();
  return {
    sources: toSourceList(rows.results),
    kind: window.kind,
    sinceDay: first.first === null ? null : new Date(first.first).toISOString().slice(0, 10),
  };
}

export async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    // One block failing must not take the page down: it reads as unavailable.
    return null;
  }
}

export async function readOverview(
  db: D1Database,
  now: Date,
  calendar: Event[] = events,
): Promise<Overview> {
  const period = overviewPeriod(now);
  const ended = latestEndedNight(now, calendar);
  const [
    appOpens,
    listening,
    visits,
    visitSources,
    push,
    topSets,
    homeTaps,
    setActions,
    lastNight,
    milestones,
  ] = await Promise.all([
    orNull(() => readDailyAppOpens(db, period)),
    orNull(() => readDailyListening(db, period)),
    orNull(async () => visitsForPeriod(await readRumHistory(db, now), period)),
    orNull(() => readVisitSources(db, period, now)),
    orNull(() => readPushDevices(db, now)),
    orNull(() => readTopSets(db, period)),
    orNull(() => readHomeTaps(db, period)),
    orNull(() => readSetActions(db, period)),
    ended ? orNull(() => readLastNight(db, ended.id)) : undefined,
    orNull(() => fetchMilestones(db, MILESTONE_WINDOW_DAYS)),
  ]);
  // The catalogue here is the build's copy, so a set uploaded since is not in
  // it: that set is named by its id, never reported as "no set was saved".
  const mostSavedId = setActions?.mostSavedSetId ?? null;
  const mostSaved = mostSavedId ? getSet(mostSavedId) : undefined;
  return {
    period: { startDay: period.startDay, endDay: period.endDay, days: period.days },
    appOpens,
    listening,
    visits,
    visitSources,
    push,
    topSets,
    homeTaps,
    setActions,
    mostSavedSet: mostSaved ? `${mostSaved.artist} · ${mostSaved.title}` : mostSavedId,
    lastNight: lastNight && {
      ...lastNight,
      title: getEvent(lastNight.eventId)?.title ?? lastNight.eventId,
    },
    milestones: milestones ?? [],
    isSampleData: false,
  };
}

// With no D1 outside Cloudflare (local dev, e2e) the page shows sample data
// and says so; with a Cloudflare env and no D1 it is null, never a fake.
export const fetchOverview = createServerFn({ method: "GET" }).handler(
  async ({ context }): Promise<Overview | null> => {
    assertAdminRole(context);
    const cf = (context as unknown as Record<string, unknown>).cloudflare as
      | { env: { DB?: D1Database }; hasCloudflareEnv: boolean }
      | undefined;
    const db = cf?.env?.DB;
    const now = new Date();
    if (!db) return cf?.hasCloudflareEnv ? null : sampleOverview(now);
    return readOverview(db, now);
  },
);
