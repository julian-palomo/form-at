// Every statement that reads or writes `plays`, so one place says what a
// listen is. A row of `plays` is one SEGMENT of a listen (a pause, a change of
// set or a checkpoint ends one), never a listen: count listens with `LISTENS`,
// never with COUNT(*). Seconds are summed over the rows, which is right as is.
//
// Each read takes the database first and its bounds in unix ms, `from`
// included and `to` not. None catches: a failed read throws, and the caller
// decides what its page shows for it.

/** What makes one listen out of its segments. A row with no session is a listen of its own. */
const LISTEN_KEY = "COALESCE(session_id, 'legacy-' || id)";
const LISTENS = `COUNT(DISTINCT ${LISTEN_KEY})`;
const DAY = "DATE(started_at/1000, 'unixepoch')";

type DayCount = { day: string; count: number };

export type NewSegment = {
  setId: string;
  setTitle: string;
  setArtist: string;
  country: string;
  startedAt: number;
  listenedSeconds: number;
  /** Played from a saved set; null when the phone didn't say. */
  isOffline: boolean | null;
  sessionId: string | null;
  endPosition: number | null;
};

export async function insertSegment(db: D1Database, segment: NewSegment): Promise<void> {
  await db
    .prepare(
      "INSERT INTO plays (set_id, set_title, set_artist, country, started_at, listened_seconds, is_offline, session_id, end_position) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      segment.setId,
      segment.setTitle,
      segment.setArtist,
      segment.country,
      segment.startedAt,
      segment.listenedSeconds,
      segment.isOffline === null ? null : segment.isOffline ? 1 : 0,
      segment.sessionId,
      segment.endPosition,
    )
    .run();
}

// ── Every listen ───────────────────────────────────────────────────────────

/** `countries` counts "unknown" as one. */
export async function readListenTotals(
  db: D1Database,
): Promise<{ listens: number; seconds: number; countries: number }> {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(listened_seconds), 0) AS seconds, ${LISTENS} AS plays,
              COUNT(DISTINCT country) AS countries
       FROM plays`,
    )
    .first<{ seconds: number; plays: number; countries: number }>();
  return {
    listens: row?.plays ?? 0,
    seconds: row?.seconds ?? 0,
    countries: row?.countries ?? 0,
  };
}

/**
 * Listens by whether they played from a saved set: yes when any segment did,
 * and in neither count when no segment says.
 */
export async function countListensBySaved(
  db: D1Database,
): Promise<{ total: number; saved: number; notSaved: number }> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) as total,
              COALESCE(SUM(saved = 1), 0) as offline_count,
              COALESCE(SUM(saved = 0), 0) as online_count
       FROM (SELECT MAX(is_offline) AS saved FROM plays GROUP BY ${LISTEN_KEY})`,
    )
    .first<{ total: number; offline_count: number; online_count: number }>();
  return {
    total: row?.total ?? 0,
    saved: row?.offline_count ?? 0,
    notSaved: row?.online_count ?? 0,
  };
}

/** The sets with the most listens, first the most listened. */
export async function readMostPlayedSets(
  db: D1Database,
  limit: number,
): Promise<{ setId: string; listens: number }[]> {
  const rows = await db
    .prepare(
      `SELECT set_id, ${LISTENS} as play_count
       FROM plays
       GROUP BY set_id
       ORDER BY play_count DESC
       LIMIT ?`,
    )
    .bind(limit)
    .all<{ set_id: string; play_count: number }>();
  return rows.results.map((row) => ({ setId: row.set_id, listens: row.play_count }));
}

export async function readListeningBySet(
  db: D1Database,
): Promise<{ setId: string; seconds: number; listens: number }[]> {
  const rows = await db
    .prepare(
      `SELECT set_id, SUM(listened_seconds) AS seconds, ${LISTENS} AS plays
       FROM plays GROUP BY set_id`,
    )
    .all<{ set_id: string; seconds: number; plays: number }>();
  return rows.results.map((row) => ({
    setId: row.set_id,
    seconds: row.seconds,
    listens: row.plays,
  }));
}

/** Listens by set id. A set with none is not in it. */
export async function countListensBySet(db: D1Database): Promise<Map<string, number>> {
  const rows = await db
    .prepare(`SELECT set_id, ${LISTENS} AS n FROM plays GROUP BY set_id`)
    .all<{ set_id: string; n: number }>();
  return new Map(rows.results.map((row) => [row.set_id, row.n]));
}

/**
 * Where each listen stored before `beforeMs` ended, in seconds into its set.
 * A listen's end is that of its latest segment (the later-inserted of two
 * stored at the same instant); when that one is unknown the listen is left
 * out, and an earlier segment's position never stands in for it.
 */
export async function readListenEnds(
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

/** When a segment was last stored; null when none ever was. */
export async function readLastSegmentAt(db: D1Database): Promise<number | null> {
  const row = await db
    .prepare("SELECT MAX(started_at) AS last FROM plays")
    .first<{ last: number | null }>();
  // An aggregate always answers one row, with NULL for an empty table.
  if (!row) throw new Error("plays last segment returned no row");
  return row.last;
}

/** Listens with a segment stored from `fromMs` on. */
export async function countListensSince(db: D1Database, fromMs: number): Promise<number> {
  const row = await db
    .prepare(`SELECT ${LISTENS} AS n FROM plays WHERE started_at >= ?`)
    .bind(fromMs)
    .first<{ n: number }>();
  if (!row) throw new Error("plays count returned no row");
  return row.n;
}

// ── The last days, by UTC day ──────────────────────────────────────────────
// Days with nothing are not in the rows. A listen across midnight counts on
// each day it touches.

const lastDays = (days: number) => `started_at >= (strftime('%s', 'now', '-${days} days') * 1000)`;

export async function readDailyListens(db: D1Database, days: number): Promise<DayCount[]> {
  const rows = await db
    .prepare(
      `SELECT ${DAY} AS day, ${LISTENS} AS count
       FROM plays
       WHERE ${lastDays(days)}
       GROUP BY day
       ORDER BY day ASC`,
    )
    .all<DayCount>();
  return rows.results;
}

export async function readDailySeconds(db: D1Database, days: number): Promise<DayCount[]> {
  const rows = await db
    .prepare(
      `SELECT ${DAY} AS day, SUM(listened_seconds) AS count
       FROM plays
       WHERE ${lastDays(days)}
       GROUP BY day
       ORDER BY day ASC`,
    )
    .all<DayCount>();
  return rows.results;
}

// ── One set ────────────────────────────────────────────────────────────────

export async function readSetTotals(
  db: D1Database,
  setId: string,
): Promise<{
  listens: number;
  seconds: number;
  countries: number;
  firstPlay: number | null;
  lastPlay: number | null;
}> {
  const row = await db
    .prepare(
      `SELECT ${LISTENS} as play_count,
              COALESCE(SUM(listened_seconds), 0) as total_seconds,
              COUNT(DISTINCT country) as country_count,
              MIN(started_at) as first_play,
              MAX(started_at) as last_play
       FROM plays WHERE set_id = ?`,
    )
    .bind(setId)
    .first<{
      play_count: number;
      total_seconds: number;
      country_count: number;
      first_play: number | null;
      last_play: number | null;
    }>();
  return {
    listens: row?.play_count ?? 0,
    seconds: row?.total_seconds ?? 0,
    countries: row?.country_count ?? 0,
    firstPlay: row?.first_play ?? null,
    lastPlay: row?.last_play ?? null,
  };
}

export async function countSetListens(db: D1Database, setId: string): Promise<number> {
  const row = await db
    .prepare(`SELECT ${LISTENS} AS n FROM plays WHERE set_id = ?`)
    .bind(setId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export async function readSetDailyListens(
  db: D1Database,
  setId: string,
  days: number,
): Promise<DayCount[]> {
  const rows = await db
    .prepare(
      `SELECT ${DAY} AS day, ${LISTENS} AS count
       FROM plays
       WHERE set_id = ? AND ${lastDays(days)}
       GROUP BY day
       ORDER BY day ASC`,
    )
    .bind(setId)
    .all<DayCount>();
  return rows.results;
}

/** The three countries with the most listens of a set, in lower case. */
export async function readTopCountries(db: D1Database, setId: string): Promise<string[]> {
  const rows = await db
    .prepare(
      `SELECT country FROM plays
       WHERE set_id = ? AND country != 'unknown'
       GROUP BY country
       ORDER BY ${LISTENS} DESC, country
       LIMIT 3`,
    )
    .bind(setId)
    .all<{ country: string }>();
  return rows.results.map((row) => row.country.toLowerCase());
}

// ── Between two moments ────────────────────────────────────────────────────
// These take the segments stored between the bounds, except the last two.

const BETWEEN = "started_at >= ? AND started_at < ?";

export async function readDailySecondsBetween(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<DayCount[]> {
  const rows = await db
    .prepare(
      `SELECT ${DAY} AS day, SUM(listened_seconds) AS count
       FROM plays
       WHERE ${BETWEEN}
       GROUP BY day`,
    )
    .bind(fromMs, toMs)
    .all<DayCount>();
  return rows.results;
}

/** Listens on each side of `middleMs`. One with segments on both counts in both. */
export async function countListensEachSide(
  db: D1Database,
  fromMs: number,
  middleMs: number,
  toMs: number,
): Promise<{ before: number; after: number }> {
  const rows = await db
    .prepare(
      `SELECT CASE WHEN started_at >= ? THEN 1 ELSE 0 END AS half, ${LISTENS} AS listens
       FROM plays
       WHERE ${BETWEEN}
       GROUP BY half`,
    )
    .bind(middleMs, fromMs, toMs)
    .all<{ half: number; listens: number }>();
  const listensIn = (half: number) => rows.results.find((row) => row.half === half)?.listens ?? 0;
  return { before: listensIn(0), after: listensIn(1) };
}

/**
 * The sets with the most time listened, with a title and artist stored with
 * their listens, for a set the catalogue no longer holds.
 */
export async function readMostListenedSets(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<{ setId: string; storedTitle: string; storedArtist: string; seconds: number }[]> {
  const rows = await db
    .prepare(
      `SELECT set_id, MAX(set_title) AS set_title, MAX(set_artist) AS set_artist,
              SUM(listened_seconds) AS seconds
       FROM plays
       WHERE ${BETWEEN}
       GROUP BY set_id
       ORDER BY seconds DESC
       LIMIT 5`,
    )
    .bind(fromMs, toMs)
    .all<{ set_id: string; set_title: string; set_artist: string; seconds: number }>();
  return rows.results.map((row) => ({
    setId: row.set_id,
    storedTitle: row.set_title,
    storedArtist: row.set_artist,
    seconds: row.seconds,
  }));
}

export async function readListeningBySetBetween(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<{ setId: string; seconds: number; listens: number }[]> {
  const rows = await db
    .prepare(
      `SELECT set_id, SUM(listened_seconds) AS seconds, ${LISTENS} AS listens
       FROM plays
       WHERE ${BETWEEN}
       GROUP BY set_id`,
    )
    .bind(fromMs, toMs)
    .all<{ set_id: string; seconds: number; listens: number }>();
  return rows.results.map(({ set_id, seconds, listens }) => ({ setId: set_id, seconds, listens }));
}

export async function readSecondsByCountry(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<{ country: string; seconds: number }[]> {
  const rows = await db
    .prepare(
      `SELECT country, SUM(listened_seconds) AS seconds FROM plays
       WHERE ${BETWEEN}
       GROUP BY country`,
    )
    .bind(fromMs, toMs)
    .all<{ country: string; seconds: number }>();
  return rows.results;
}

/** `countListensBySaved`'s rule, over the segments between the bounds. */
export async function countListensBySavedBetween(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<{ saved: number; notSaved: number; unknown: number }> {
  const rows = await db
    .prepare(
      `SELECT saved, COUNT(*) AS listens FROM (
         SELECT MAX(is_offline) AS saved FROM plays
         WHERE ${BETWEEN}
         GROUP BY ${LISTEN_KEY}
       ) GROUP BY saved`,
    )
    .bind(fromMs, toMs)
    .all<{ saved: number | null; listens: number }>();
  const listensWhere = (saved: number | null) =>
    rows.results.find((row) => row.saved === saved)?.listens ?? 0;
  return { saved: listensWhere(1), notSaved: listensWhere(0), unknown: listensWhere(null) };
}

// A listen belongs to the moment of its first segment. The inner query of the
// two reads below takes every row: a listen that started before the bounds
// and has a segment inside them must stay out, which a filter on the segments
// could not do.
const FIRST_SEGMENTS = `(SELECT MIN(started_at) AS first FROM plays GROUP BY ${LISTEN_KEY})`;

export async function countListensStarted(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n
       FROM ${FIRST_SEGMENTS}
       WHERE first >= ? AND first < ?`,
    )
    .bind(fromMs, toMs)
    .first<{ n: number }>();
  if (!row) throw new Error("plays count returned no row");
  return row.n;
}

/** Listens started in each whole hour, in hours since the epoch. */
export async function countListensStartedByHour(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<{ hour: number; n: number }[]> {
  const rows = await db
    .prepare(
      `SELECT first / 3600000 AS hour, COUNT(*) AS n
       FROM ${FIRST_SEGMENTS}
       WHERE first >= ? AND first < ?
       GROUP BY hour
       ORDER BY hour`,
    )
    .bind(fromMs, toMs)
    .all<{ hour: number; n: number }>();
  return rows.results;
}

/** The statements of `pnpm stats`, which runs them through wrangler and has no binding. */
export const LISTENS_REPORT = {
  perSet: `
    SELECT set_id, set_title, set_artist,
           ${LISTENS} AS plays,
           SUM(listened_seconds) AS total_seconds,
           ROUND(SUM(listened_seconds) * 1.0 / ${LISTENS}) AS avg_seconds,
           MIN(started_at) AS first_play,
           MAX(started_at) AS last_play
    FROM plays
    GROUP BY set_id
    ORDER BY plays DESC`,
  totals: `
    SELECT ${LISTENS} AS plays,
           COUNT(DISTINCT set_id) AS unique_sets,
           COUNT(DISTINCT country) AS countries,
           SUM(listened_seconds) AS total_seconds,
           ROUND(SUM(listened_seconds) * 1.0 / ${LISTENS}) AS avg_seconds
    FROM plays`,
  countries: `
    SELECT country, ${LISTENS} AS plays, SUM(listened_seconds) AS total_seconds
    FROM plays
    GROUP BY country
    ORDER BY plays DESC`,
  matrix: `
    SELECT set_id, country, ${LISTENS} AS plays
    FROM plays
    GROUP BY set_id, country
    ORDER BY set_id, plays DESC`,
  daily: `
    SELECT ${DAY} AS day,
           ${LISTENS} AS plays,
           SUM(listened_seconds) AS total_seconds
    FROM plays
    GROUP BY day
    ORDER BY day DESC`,
};
