// Read side of the Music page: how much is listened, which set, from where,
// from which place a share or a save is tapped, and where in a set people
// leave. Read-only aggregates over `plays` and `events`; no row of `plays`
// leaves the server.
//
// Every read stands on its own, as on the Overview: a block that can't be
// read is null, never 0 and never an empty list, and the rest still renders.
import { fetchUploadedSets } from "@form-at/data/sets";
import { createServerFn } from "@tanstack/react-start";
import { assertAdminRole } from "~/utils/accessRole";
import { UNKNOWN_COUNTRY, countryName } from "~/utils/countryName";
import { durationToSeconds } from "~/utils/duration";
import { type ListeningTimes, toListeningTimes } from "~/utils/listeningTimes";
import type { Milestone } from "~/utils/milestones";
import { type Period, overviewPeriod } from "~/utils/period";
import { DISTINCT_PLAYS, fetchMilestones } from "./admin-stats";
import { type Listening, MILESTONE_WINDOW_DAYS, orNull, readDailyListening } from "./overview";
import { sampleMusic } from "./sample-music";

/** A set's leaving curve is drawn only from this many listens with a known end. */
export const LEAVING_CURVE_MIN_LISTENS = 20;
/** Countries named before the rest are summed as "Elsewhere". */
const COUNTRIES_NAMED = 3;

/** Listens of the last four weeks by whether they played from a saved set. */
export type SavedShare = { fromSaved: number; notFromSaved: number; unknown: number };

export type SetRow = {
  setId: string;
  /** "artist · title". */
  name: string;
  seconds: number;
  listens: number;
  /** How far into the set an average listen gets, 0 to 1; null with no listens or no duration. */
  reach: number | null;
  saves: number;
};

export type CountryShare = { label: string; seconds: number };

export type LeavingCurve = {
  /** Listens of the set whose end is known. */
  listens: number;
  /** Share of those listens still going at 0%, 10% … 100% of the set; null while too few. */
  points: number[] | null;
};

export type SetCurve = LeavingCurve & { setId: string; name: string };

// The places a share or a save can be tapped, as `events.place` stores them.
// The web app holds the same list in `utils/trackableEvents.ts`; apps never
// import each other, so a place added there is added here too.
export const TAP_PLACES = ["card", "set-page", "player"] as const;
export type TapPlace = (typeof TAP_PLACES)[number];
export type TapPlaceCounts = Record<TapPlace, number>;
/** Share taps and save taps, by the place each was tapped. */
export type TapPlaces = { shares: TapPlaceCounts; saves: TapPlaceCounts };

export type Music = {
  period: Pick<Period, "startDay" | "endDay" | "days">;
  listening: Listening | null;
  savedShare: SavedShare | null;
  setRows: SetRow[] | null;
  countries: CountryShare[] | null;
  /** Taps of the last four weeks and of this week so far. */
  tapPlaces: TapPlaces | null;
  curves: SetCurve[] | null;
  /** When listens of the whole period start, in Glasgow time. */
  listeningTimes: ListeningTimes | null;
  milestones: Milestone[];
  isSampleData: boolean;
};

// The key that makes a listen out of its stored segments: the same one
// DISTINCT_PLAYS counts by.
const LISTEN_KEY = "COALESCE(session_id, 'legacy-' || id)";

/**
 * Listens of the last four weeks, by whether they played from a saved set. A
 * listen counts as from a saved set when any of its segments did, and as
 * unknown only when none of them says.
 */
export async function readSavedShare(db: D1Database, period: Period): Promise<SavedShare> {
  const rows = await db
    .prepare(
      `SELECT saved, COUNT(*) AS listens FROM (
         SELECT MAX(is_offline) AS saved FROM plays
         WHERE started_at >= ? AND started_at < ?
         GROUP BY ${LISTEN_KEY}
       ) GROUP BY saved`,
    )
    .bind(period.midMs, period.endMs)
    .all<{ saved: number | null; listens: number }>();
  const listensWhere = (saved: number | null) =>
    rows.results.find((row) => row.saved === saved)?.listens ?? 0;
  return { fromSaved: listensWhere(1), notFromSaved: listensWhere(0), unknown: listensWhere(null) };
}

/**
 * One row per set of the live catalogue, most listened first, over the last
 * four weeks. A set nobody listened to has 0 listens, which is a real zero.
 */
export async function readSetRows(db: D1Database, period: Period): Promise<SetRow[]> {
  const [sets, plays, saves] = await Promise.all([
    fetchUploadedSets(db),
    db
      .prepare(
        `SELECT set_id, SUM(listened_seconds) AS seconds, ${DISTINCT_PLAYS} AS listens
         FROM plays
         WHERE started_at >= ? AND started_at < ?
         GROUP BY set_id`,
      )
      .bind(period.midMs, period.endMs)
      .all<{ set_id: string; seconds: number; listens: number }>(),
    db
      .prepare(
        `SELECT set_id, COUNT(*) AS n FROM events
         WHERE event_type = 'save_click' AND set_id IS NOT NULL
           AND created_at >= ? AND created_at < ?
         GROUP BY set_id`,
      )
      .bind(period.midMs, period.endMs)
      .all<{ set_id: string; n: number }>(),
  ]);
  const playsById = new Map(plays.results.map((row) => [row.set_id, row]));
  const savesById = new Map(saves.results.map((row) => [row.set_id, row.n]));
  return sets
    .map((set) => {
      const seconds = playsById.get(set.id)?.seconds ?? 0;
      const listens = playsById.get(set.id)?.listens ?? 0;
      const length = durationToSeconds(set.duration);
      return {
        setId: set.id,
        name: `${set.artist} · ${set.title}`,
        seconds,
        listens,
        reach: length && listens > 0 ? Math.min(1, seconds / listens / length) : null,
        saves: savesById.get(set.id) ?? 0,
      };
    })
    .sort((a, b) => b.seconds - a.seconds);
}

/** The most listened countries by name, then "Elsewhere", then "Unknown". */
export function toCountryShares(rows: { country: string; seconds: number }[]): CountryShare[] {
  const byLabel = new Map<string, number>();
  for (const row of rows) {
    const label = countryName(row.country);
    byLabel.set(label, (byLabel.get(label) ?? 0) + row.seconds);
  }
  const unknown = byLabel.get(UNKNOWN_COUNTRY) ?? 0;
  byLabel.delete(UNKNOWN_COUNTRY);
  const named = [...byLabel]
    .map(([label, seconds]) => ({ label, seconds }))
    .sort((a, b) => b.seconds - a.seconds);
  const elsewhere = named
    .slice(COUNTRIES_NAMED)
    .reduce((total, country) => total + country.seconds, 0);
  return [
    ...named.slice(0, COUNTRIES_NAMED),
    ...(elsewhere > 0 ? [{ label: "Elsewhere", seconds: elsewhere }] : []),
    ...(unknown > 0 ? [{ label: UNKNOWN_COUNTRY, seconds: unknown }] : []),
  ];
}

export async function readCountries(db: D1Database, period: Period): Promise<CountryShare[]> {
  const rows = await db
    .prepare(
      `SELECT country, SUM(listened_seconds) AS seconds FROM plays
       WHERE started_at >= ? AND started_at < ?
       GROUP BY country`,
    )
    .bind(period.midMs, period.endMs)
    .all<{ country: string; seconds: number }>();
  return toCountryShares(rows.results);
}

/**
 * Where each listen stored before `beforeMs` ended, in seconds into its set.
 * A listen's end is that of its latest segment (the later-inserted of two
 * stored at the same instant); when that one is unknown the listen is left
 * out, and an earlier segment's position never stands in for it.
 */
export async function readLeavingEnds(
  db: D1Database,
  beforeMs: number,
): Promise<{ setId: string; end: number }[]> {
  const rows = await db
    .prepare(
      `SELECT set_id, end_position FROM (
         SELECT set_id, end_position,
                ROW_NUMBER() OVER (
                  PARTITION BY ${LISTEN_KEY} ORDER BY started_at DESC, id DESC
                ) AS latest
         FROM plays
         WHERE started_at < ?
       ) WHERE latest = 1 AND end_position IS NOT NULL`,
    )
    .bind(beforeMs)
    .all<{ set_id: string; end_position: number }>();
  return rows.results.map((row) => ({ setId: row.set_id, end: row.end_position }));
}

/**
 * From where a set's listens ended, the share still going at each tenth of
 * it. Too few listens, or a set with no known length, give the count alone:
 * one person would move such a curve by more than it can say.
 */
export function leavingCurve(ends: number[], lengthSeconds: number | null): LeavingCurve {
  if (ends.length < LEAVING_CURVE_MIN_LISTENS || !lengthSeconds) {
    return { listens: ends.length, points: null };
  }
  const points = Array.from({ length: 11 }, (_, tenth) => {
    const position = (tenth * lengthSeconds) / 10;
    return ends.filter((end) => end >= position).length / ends.length;
  });
  return { listens: ends.length, points };
}

/** The leaving curve of every set of the live catalogue, from every listen with a known end. */
async function readLeavingCurves(db: D1Database, beforeMs: number): Promise<SetCurve[]> {
  const [sets, ends] = await Promise.all([fetchUploadedSets(db), readLeavingEnds(db, beforeMs)]);
  return sets.map((set) => ({
    setId: set.id,
    name: `${set.artist} · ${set.title}`,
    ...leavingCurve(
      ends.filter((row) => row.setId === set.id).map((row) => row.end),
      durationToSeconds(set.duration),
    ),
  }));
}

/**
 * Listens that started in the period, counted by the whole hour (hours since
 * the epoch) of their earliest segment. The inner query reads every listen:
 * one that started before the period and has a segment inside it must stay
 * out, which a filter on the segments could not do.
 */
export async function readListeningTimes(
  db: D1Database,
  period: Period,
): Promise<{ hour: number; n: number }[]> {
  const result = await db
    .prepare(
      `SELECT first / 3600000 AS hour, COUNT(*) AS n
       FROM (SELECT MIN(started_at) AS first FROM plays GROUP BY ${LISTEN_KEY})
       WHERE first >= ? AND first < ?
       GROUP BY hour
       ORDER BY hour`,
    )
    .bind(period.startMs, period.endMs)
    .all<{ hour: number; n: number }>();
  return result.results;
}

const isTapPlace = (value: string): value is TapPlace =>
  (TAP_PLACES as readonly string[]).includes(value);

/**
 * Share taps and save taps from `fromMs` up to, and not including, `toMs`, by
 * the place each was tapped. A tap stored with no place is left out: it
 * could have been in any of them.
 */
export async function readTapPlaces(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<TapPlaces> {
  const result = await db
    .prepare(
      `SELECT event_type, place, COUNT(*) AS n FROM events
       WHERE event_type IN ('share_click', 'save_click') AND place IS NOT NULL
         AND created_at >= ? AND created_at < ?
       GROUP BY event_type, place`,
    )
    .bind(fromMs, toMs)
    .all<{ event_type: string; place: string; n: number }>();
  const tapPlaces: TapPlaces = {
    shares: { card: 0, "set-page": 0, player: 0 },
    saves: { card: 0, "set-page": 0, player: 0 },
  };
  for (const row of result.results) {
    if (!isTapPlace(row.place)) continue;
    const counts = row.event_type === "share_click" ? tapPlaces.shares : tapPlaces.saves;
    counts[row.place] = row.n;
  }
  return tapPlaces;
}

export async function readMusic(db: D1Database, now: Date): Promise<Music> {
  const period = overviewPeriod(now);
  const [listening, savedShare, setRows, countries, tapPlaces, curves, listeningTimes, milestones] =
    await Promise.all([
      orNull(() => readDailyListening(db, period)),
      orNull(() => readSavedShare(db, period)),
      orNull(() => readSetRows(db, period)),
      orNull(() => readCountries(db, period)),
      // A tap's place is stored only for recent taps, so this reads up to now
      // as the curves do: the first tap with a place shows the day it happens.
      orNull(() => readTapPlaces(db, period.midMs, now.getTime())),
      // Ends are stored only for recent listens, so the curve reads up to now
      // and not the period, which stops at the last whole week.
      orNull(() => readLeavingCurves(db, now.getTime())),
      orNull(async () => toListeningTimes(await readListeningTimes(db, period))),
      orNull(() => fetchMilestones(db, MILESTONE_WINDOW_DAYS)),
    ]);
  return {
    period: { startDay: period.startDay, endDay: period.endDay, days: period.days },
    listening,
    savedShare,
    setRows,
    countries,
    tapPlaces,
    curves,
    listeningTimes,
    milestones: milestones ?? [],
    isSampleData: false,
  };
}

// With no D1 outside Cloudflare (local dev, e2e) the page shows sample data
// and says so; with a Cloudflare env and no D1 it is null, never a fake.
export const fetchMusic = createServerFn({ method: "GET" }).handler(
  async ({ context }): Promise<Music | null> => {
    assertAdminRole(context);
    const cf = (context as unknown as Record<string, unknown>).cloudflare as
      | { env: { DB?: D1Database }; hasCloudflareEnv: boolean }
      | undefined;
    const now = new Date();
    const db = cf?.env?.DB;
    if (!db) return cf?.hasCloudflareEnv ? null : sampleMusic(now);
    return readMusic(db, now);
  },
);
