// Every statement that reads or writes `plays` or `listens`, so one place says
// what a listen is. `listens` is written, and read only to tell which ids are
// stored and to compare both counts: no figure shown reads it.
// The phone names a listen and sends the same id both ways, as `session_id`
// in `plays` and as `id` in `listens`. A row of `plays` is one SEGMENT of a
// listen (a pause, a change of set or a checkpoint ends one), never a listen:
// count listens from `listensOf`, never from the rows. A listen counts once it reaches
// `COUNTED_FROM_SECONDS`, and belongs to the moment and the country it started
// in. Time listened is every second of every segment, counted or not.
//
// Each read that runs here takes the database first and its bounds in unix
// ms, `from` included and `to` not; the statements of the two scripts are
// text, run through wrangler. None catches: a failed read throws, and the caller
// decides what its page shows for it.

/** What makes one listen out of its segments. A row with no session is a listen of its own. */
const LISTEN_KEY = "COALESCE(session_id, 'legacy-' || id)";

/** The seconds from which a listen counts, over all its segments. */
const COUNTED_FROM_SECONDS = 20;

/**
 * One row per listen of the segments `where` lets through, for a FROM. `counts`
 * is 1 or 0. `where` may only pick whole sets: a listen is judged on all its
 * seconds, so bounds in time go outside, on `started`.
 *
 * MIN must stay the only MIN or MAX in it: then SQLite takes `country`, the
 * title and the artist from the first segment.
 */
const listensOf = (where = "") => `(
  SELECT set_id, set_title, set_artist, country,
         MIN(started_at) AS started,
         SUM(is_offline) > 0 AS saved,
         SUM(listened_seconds) AS seconds,
         SUM(listened_seconds) >= ${COUNTED_FROM_SECONDS} AS counts
  FROM plays ${where}
  GROUP BY set_id, ${LISTEN_KEY})`;
const LISTENS = listensOf();
const LISTENS_OF_SET = listensOf("WHERE set_id = ?");

const DAY = "DATE(started_at/1000, 'unixepoch')";
const START_DAY = "DATE(started/1000, 'unixepoch')";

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

/** A report of a listen as it is stored, its times already on the server's clock. */
export type StoredListen = {
  id: string;
  setId: string;
  setTitle: string;
  setArtist: string;
  country: string;
  startedAt: number;
  lastListenedAt: number;
  listenedSeconds: number;
  endPosition: number | null;
  seq: number;
  isSaved: boolean;
  appVersion: string | null;
  receivedAt: number;
};

/**
 * Stores a report so that any number of copies, in any order, leave the same
 * row: the largest total and the largest `seq`, with the state of the report
 * that had it. The set, the country and the start are the first report's, so a
 * later one can't move the listen, and no indexed column is ever updated.
 */
export async function storeListen(db: D1Database, listen: StoredListen): Promise<void> {
  await db
    .prepare(
      `INSERT INTO listens (id, set_id, set_title, set_artist, country, started_at,
         last_listened_at, listened_seconds, end_position, seq, is_saved, app_version, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         listened_seconds = MAX(listened_seconds, excluded.listened_seconds),
         seq = MAX(seq, excluded.seq),
         last_listened_at = CASE WHEN excluded.seq > seq THEN excluded.last_listened_at ELSE last_listened_at END,
         end_position = CASE WHEN excluded.seq > seq THEN excluded.end_position ELSE end_position END,
         is_saved = CASE WHEN excluded.seq > seq THEN excluded.is_saved ELSE is_saved END,
         app_version = CASE WHEN excluded.seq > seq THEN excluded.app_version ELSE app_version END,
         received_at = excluded.received_at`,
    )
    .bind(
      listen.id,
      listen.setId,
      listen.setTitle,
      listen.setArtist,
      listen.country,
      listen.startedAt,
      listen.lastListenedAt,
      listen.listenedSeconds,
      listen.endPosition,
      listen.seq,
      listen.isSaved ? 1 : 0,
      listen.appVersion,
      listen.receivedAt,
    )
    .run();
}

/** Which of these listen ids already have a row. */
export async function readStoredListenIds(db: D1Database, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { results } = await db
    .prepare(`SELECT id FROM listens WHERE id IN (${ids.map(() => "?").join(", ")})`)
    .bind(...ids)
    .all<{ id: string }>();
  return new Set(results.map((row) => row.id));
}

// ── Every listen ───────────────────────────────────────────────────────────

/** What a set, or all of them, was listened to. */
type Listening = {
  listens: number;
  seconds: number;
  /** The seconds of the listens that count: what an average per listen divides. */
  countedSeconds: number;
};

/** `countries` counts "unknown" as one. */
export async function readListenTotals(db: D1Database): Promise<Listening & { countries: number }> {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(seconds), 0) AS seconds,
              COALESCE(SUM(counts), 0) AS listens,
              COALESCE(SUM(seconds * counts), 0) AS counted_seconds,
              COUNT(DISTINCT CASE WHEN counts THEN country END) AS countries
       FROM ${LISTENS}`,
    )
    .first<{ seconds: number; listens: number; counted_seconds: number; countries: number }>();
  return {
    listens: row?.listens ?? 0,
    seconds: row?.seconds ?? 0,
    countedSeconds: row?.counted_seconds ?? 0,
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
       FROM ${LISTENS} WHERE counts`,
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
      `SELECT set_id, COUNT(*) AS play_count
       FROM ${LISTENS} WHERE counts
       GROUP BY set_id
       ORDER BY play_count DESC
       LIMIT ?`,
    )
    .bind(limit)
    .all<{ set_id: string; play_count: number }>();
  return rows.results.map((row) => ({ setId: row.set_id, listens: row.play_count }));
}

/** A set with time listened and no listen that counts is in it, with 0 listens. */
export async function readListeningBySet(
  db: D1Database,
): Promise<({ setId: string } & Listening)[]> {
  const rows = await db
    .prepare(
      `SELECT set_id, SUM(seconds) AS seconds, SUM(counts) AS listens,
              SUM(seconds * counts) AS counted_seconds
       FROM ${LISTENS} GROUP BY set_id`,
    )
    .all<{ set_id: string; seconds: number; listens: number; counted_seconds: number }>();
  return rows.results.map((row) => ({
    setId: row.set_id,
    seconds: row.seconds,
    listens: row.listens,
    countedSeconds: row.counted_seconds,
  }));
}

/** Listens by set id. A set with none is not in it. */
export async function countListensBySet(db: D1Database): Promise<Map<string, number>> {
  const rows = await db
    .prepare(`SELECT set_id, COUNT(*) AS n FROM ${LISTENS} WHERE counts GROUP BY set_id`)
    .all<{ set_id: string; n: number }>();
  return new Map(rows.results.map((row) => [row.set_id, row.n]));
}

/**
 * Where each listen that counts, stored before `beforeMs` ended, in seconds into its set.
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
         WHERE started_at < ? AND ${LISTEN_KEY} IN (
           SELECT ${LISTEN_KEY} FROM plays
           GROUP BY set_id, ${LISTEN_KEY}
           HAVING SUM(listened_seconds) >= ${COUNTED_FROM_SECONDS}
         )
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

/** Listens that count, with a segment stored from `fromMs` on. */
export async function countListensSince(db: D1Database, fromMs: number): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM (
         SELECT 1 FROM plays
         GROUP BY set_id, ${LISTEN_KEY}
         HAVING MAX(started_at) >= ? AND SUM(listened_seconds) >= ${COUNTED_FROM_SECONDS}
       )`,
    )
    .bind(fromMs)
    .first<{ n: number }>();
  if (!row) throw new Error("plays count returned no row");
  return row.n;
}

// ── The last days, by UTC day ──────────────────────────────────────────────
// Days with nothing are not in the rows. A listen across midnight counts on the
// day it started; its seconds go to the day each segment was stored.

const lastDays = (moment: "started" | "started_at", days: number) =>
  `${moment} >= (strftime('%s', 'now', '-${days} days') * 1000)`;

export async function readDailyListens(db: D1Database, days: number): Promise<DayCount[]> {
  const rows = await db
    .prepare(
      `SELECT ${START_DAY} AS day, COUNT(*) AS count
       FROM ${LISTENS}
       WHERE counts AND ${lastDays("started", days)}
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
       WHERE ${lastDays("started_at", days)}
       GROUP BY day
       ORDER BY day ASC`,
    )
    .all<DayCount>();
  return rows.results;
}

// ── One set ────────────────────────────────────────────────────────────────

/** `firstPlay` and `lastPlay` are when the first and the last listen that count started. */
export async function readSetTotals(
  db: D1Database,
  setId: string,
): Promise<Listening & { countries: number; firstPlay: number | null; lastPlay: number | null }> {
  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(counts), 0) AS play_count,
              COALESCE(SUM(seconds), 0) AS total_seconds,
              COALESCE(SUM(seconds * counts), 0) AS counted_seconds,
              COUNT(DISTINCT CASE WHEN counts THEN country END) AS country_count,
              MIN(CASE WHEN counts THEN started END) AS first_play,
              MAX(CASE WHEN counts THEN started END) AS last_play
       FROM ${LISTENS_OF_SET}`,
    )
    .bind(setId)
    .first<{
      play_count: number;
      total_seconds: number;
      counted_seconds: number;
      country_count: number;
      first_play: number | null;
      last_play: number | null;
    }>();
  return {
    listens: row?.play_count ?? 0,
    seconds: row?.total_seconds ?? 0,
    countedSeconds: row?.counted_seconds ?? 0,
    countries: row?.country_count ?? 0,
    firstPlay: row?.first_play ?? null,
    lastPlay: row?.last_play ?? null,
  };
}

export async function countSetListens(db: D1Database, setId: string): Promise<number> {
  const row = await db
    .prepare(`SELECT COUNT(*) AS n FROM ${LISTENS_OF_SET} WHERE counts`)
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
      `SELECT ${START_DAY} AS day, COUNT(*) AS count
       FROM ${LISTENS_OF_SET}
       WHERE counts AND ${lastDays("started", days)}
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
      `SELECT country FROM ${LISTENS_OF_SET}
       WHERE counts AND country != 'unknown'
       GROUP BY country
       ORDER BY COUNT(*) DESC, country
       LIMIT 3`,
    )
    .bind(setId)
    .all<{ country: string }>();
  return rows.results.map((row) => row.country.toLowerCase());
}

// ── Between two moments ────────────────────────────────────────────────────
// Seconds are those of the segments stored between the bounds. Listens are the
// ones that started between them, judged whole: that reads every row, because a
// listen from before the bounds with a segment inside them must stay out.

const BETWEEN = "started_at >= ? AND started_at < ?";
const STARTED_BETWEEN = "started >= ? AND started < ?";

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

/** The listens that started on each side of `middleMs`, and the seconds of those listens. */
export async function countListensEachSide(
  db: D1Database,
  fromMs: number,
  middleMs: number,
  toMs: number,
): Promise<Record<"before" | "after", { listens: number; seconds: number }>> {
  const rows = await db
    .prepare(
      `SELECT started >= ? AS half, COUNT(*) AS listens, SUM(seconds) AS seconds
       FROM ${LISTENS}
       WHERE counts AND ${STARTED_BETWEEN}
       GROUP BY half`,
    )
    .bind(middleMs, fromMs, toMs)
    .all<{ half: number; listens: number; seconds: number }>();
  const side = (half: number) => {
    const row = rows.results.find((found) => found.half === half);
    return { listens: row?.listens ?? 0, seconds: row?.seconds ?? 0 };
  };
  return { before: side(0), after: side(1) };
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

/** A set with time listened and no listen that counts is in it, with 0 listens. */
export async function readListeningBySetBetween(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<({ setId: string } & Listening)[]> {
  const [stored, counted] = await Promise.all([
    db
      .prepare(
        `SELECT set_id, SUM(listened_seconds) AS seconds
         FROM plays
         WHERE ${BETWEEN}
         GROUP BY set_id`,
      )
      .bind(fromMs, toMs)
      .all<{ set_id: string; seconds: number }>(),
    db
      .prepare(
        `SELECT set_id, COUNT(*) AS listens, SUM(seconds) AS seconds
         FROM ${LISTENS}
         WHERE counts AND ${STARTED_BETWEEN}
         GROUP BY set_id`,
      )
      .bind(fromMs, toMs)
      .all<{ set_id: string; listens: number; seconds: number }>(),
  ]);
  const countedOf = new Map(counted.results.map((row) => [row.set_id, row]));
  return stored.results.map(({ set_id, seconds }) => ({
    setId: set_id,
    seconds,
    listens: countedOf.get(set_id)?.listens ?? 0,
    countedSeconds: countedOf.get(set_id)?.seconds ?? 0,
  }));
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

/** `countListensBySaved`'s rule, over the listens that started between the bounds. */
export async function countListensBySavedBetween(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<{ saved: number; notSaved: number; unknown: number }> {
  const rows = await db
    .prepare(
      `SELECT saved, COUNT(*) AS listens
       FROM ${LISTENS}
       WHERE counts AND ${STARTED_BETWEEN}
       GROUP BY saved`,
    )
    .bind(fromMs, toMs)
    .all<{ saved: number | null; listens: number }>();
  const listensWhere = (saved: number | null) =>
    rows.results.find((row) => row.saved === saved)?.listens ?? 0;
  return { saved: listensWhere(1), notSaved: listensWhere(0), unknown: listensWhere(null) };
}

export async function countListensStarted(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n
       FROM ${LISTENS}
       WHERE counts AND ${STARTED_BETWEEN}`,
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
      `SELECT started / 3600000 AS hour, COUNT(*) AS n
       FROM ${LISTENS}
       WHERE counts AND ${STARTED_BETWEEN}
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
           SUM(counts) AS plays,
           SUM(seconds) AS total_seconds,
           ROUND(SUM(seconds * counts) * 1.0 / SUM(counts)) AS avg_seconds,
           MIN(CASE WHEN counts THEN started END) AS first_play,
           MAX(CASE WHEN counts THEN started END) AS last_play
    FROM ${LISTENS}
    GROUP BY set_id
    ORDER BY plays DESC`,
  totals: `
    SELECT SUM(counts) AS plays,
           COUNT(DISTINCT CASE WHEN counts THEN set_id END) AS unique_sets,
           COUNT(DISTINCT CASE WHEN counts THEN country END) AS countries,
           SUM(seconds) AS total_seconds,
           ROUND(SUM(seconds * counts) * 1.0 / SUM(counts)) AS avg_seconds
    FROM ${LISTENS}`,
  countries: `
    SELECT country, SUM(counts) AS plays, SUM(seconds) AS total_seconds
    FROM ${LISTENS}
    GROUP BY country
    ORDER BY plays DESC`,
  matrix: `
    SELECT set_id, country, COUNT(*) AS plays
    FROM ${LISTENS} WHERE counts
    GROUP BY set_id, country
    ORDER BY set_id, plays DESC`,
  daily: `
    SELECT day, COALESCE(started_here, 0) AS plays, total_seconds
    FROM (SELECT ${DAY} AS day, SUM(listened_seconds) AS total_seconds FROM plays GROUP BY day)
    LEFT JOIN (
      SELECT ${START_DAY} AS day, COUNT(*) AS started_here
      FROM ${LISTENS} WHERE counts GROUP BY day
    ) USING (day)
    ORDER BY day DESC`,
};

/** A listen the server last heard of this close to the run may still be going. */
const SETTLED_AFTER_MS = 10 * 60_000;

/**
 * The statements of `pnpm compare-listens`: the listens that carry an id, as
 * `plays` holds them beside as `listens` does, paired by id and set. They go
 * through wrangler, which binds no values, so both times are written into the
 * text and must be whole numbers.
 *
 * A listen is in when it started at or after `fromMs`. One with a row in
 * `listens` is placed by that row's start, which is the phone's corrected
 * clock; one with segments only, by its first segment's, which is the
 * server's clock when the segment arrived. One the server last heard of
 * within 10 minutes of `nowMs` is left out, and counted by `stillGoing`: a
 * listen can be continued for 5 minutes, and `plays` gets a segment every 2.
 *
 * `idsOverSets` follows neither rule: it takes the ids with any segment from
 * `fromMs` on and the rows started from then, settled or not.
 */
export function listensComparison(fromMs: number, nowMs: number) {
  if (!Number.isSafeInteger(fromMs) || !Number.isSafeInteger(nowMs)) {
    throw new Error("listensComparison takes whole numbers of milliseconds");
  }
  const old = `(
    SELECT session_id AS id, set_id, MIN(started_at) AS started,
           MAX(started_at) AS last, SUM(listened_seconds) AS seconds
    FROM plays WHERE session_id IS NOT NULL
    GROUP BY set_id, session_id)`;
  const pairs = `(
    SELECT n.id AS id, n.set_id AS set_id, n.started_at AS started,
           o.seconds AS old_seconds, n.listened_seconds AS new_seconds,
           n.seq AS seq, n.app_version AS app_version,
           MAX(n.received_at, COALESCE(o.last, 0)) AS last
    FROM listens n LEFT JOIN ${old} o ON o.id = n.id AND o.set_id = n.set_id
    UNION ALL
    SELECT o.id, o.set_id, o.started, o.seconds, NULL, NULL, NULL, o.last
    FROM ${old} o LEFT JOIN listens n ON n.id = o.id AND n.set_id = o.set_id
    WHERE n.id IS NULL)`;
  const inWindow = `started >= ${fromMs}`;
  const settled = `last < ${nowMs - SETTLED_AFTER_MS}`;
  const compared = `(SELECT * FROM ${pairs} WHERE ${inWindow} AND ${settled})`;
  const side = `CASE WHEN old_seconds IS NULL THEN 'only in listens'
                     WHEN new_seconds IS NULL THEN 'only in plays'
                     ELSE 'both' END`;
  const counted = (seconds: string) => `COALESCE(SUM(${seconds} >= ${COUNTED_FROM_SECONDS}), 0)`;
  const apart = "old_seconds - new_seconds";
  const onlyOne = (missing: string, seconds: string) => `
    SELECT * FROM (
      SELECT ${side} AS side, id, set_id, started, ${seconds} AS seconds
      FROM ${compared} WHERE ${missing} IS NULL
      ORDER BY started, id LIMIT 20)`;
  return {
    byDay: `
      SELECT ${START_DAY} AS day,
             ${counted("old_seconds")} AS old_listens,
             COALESCE(SUM(old_seconds), 0) AS old_seconds,
             ${counted("new_seconds")} AS new_listens,
             COALESCE(SUM(new_seconds), 0) AS new_seconds
      FROM ${compared}
      GROUP BY day
      ORDER BY day`,
    pairs: `
      SELECT ${side} AS side, COUNT(*) AS n,
             ${counted("old_seconds")} AS old_counted,
             ${counted("new_seconds")} AS new_counted
      FROM ${compared}
      GROUP BY side
      ORDER BY side`,
    apart: `
      SELECT CASE WHEN ${apart} <= -60 THEN '-60 or less'
                  WHEN ${apart} <= -6 THEN '-59 to -6'
                  WHEN ${apart} <= 5 THEN '-5 to 5'
                  WHEN ${apart} <= 59 THEN '6 to 59'
                  ELSE '60 or more' END AS band,
             COUNT(*) AS n, SUM(${apart}) AS seconds
      FROM ${compared}
      WHERE old_seconds IS NOT NULL AND new_seconds IS NOT NULL
      GROUP BY band
      ORDER BY MIN(${apart})`,
    furthest: `
      SELECT id, set_id, old_seconds, new_seconds, seq, app_version
      FROM ${compared}
      WHERE old_seconds <> new_seconds
      ORDER BY ABS(${apart}) DESC, id
      LIMIT 20`,
    onlyOne: `${onlyOne("old_seconds", "new_seconds")}
      UNION ALL ${onlyOne("new_seconds", "old_seconds")}`,
    idsOverSets: `
      SELECT
        (SELECT COUNT(*) FROM (
           SELECT session_id FROM plays WHERE session_id IS NOT NULL
           GROUP BY session_id
           HAVING COUNT(DISTINCT set_id) > 1 AND MAX(started_at) >= ${fromMs})) AS ids_over_sets,
        (SELECT COUNT(*) FROM listens n
         WHERE n.started_at >= ${fromMs} AND EXISTS (
           SELECT 1 FROM plays p WHERE p.session_id = n.id AND p.set_id <> n.set_id)
        ) AS rows_with_another_set`,
    stillGoing: `SELECT COUNT(*) AS n FROM ${pairs} WHERE ${inWindow} AND NOT ${settled}`,
  };
}
