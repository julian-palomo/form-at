import { createServerFn } from "@tanstack/react-start";
import { parseSetId } from "./r2Keys";

export type SetStats = {
  playCount: number;
  totalSeconds: number;
  /** Listening per play: totalSeconds ÷ playCount (avgSecondsPerPlay). */
  avgSeconds: number;
  countryCount: number;
  firstPlay: number | null;
  lastPlay: number | null;
  topCountries: string[];
  /** Plays grouped into TREND_BUCKET_DAYS-day buckets over the last
   * TREND_WINDOW_DAYS, oldest first. Bucketing smooths low daily volume
   * into a readable sparkline; one bar per week reads much better than 60
   * mostly-empty daily bars. */
  weeklyPlays: number[];
};

export const TREND_WINDOW_DAYS = 60;

/**
 * Seconds listened per play: everything listened ÷ distinct plays. Never an
 * AVG over `plays` rows: a row is one listening SEGMENT (a pause or a
 * checkpoint starts a new one), so that average is well short of a play. Rows from before session_id existed still count as one play each,
 * so older sets read low by however often their listeners paused. 0 with no
 * plays.
 */
export function avgSecondsPerPlay(totalSeconds: number, plays: number): number {
  return plays > 0 ? Math.round(totalSeconds / plays) : 0;
}
export const TREND_BUCKET_DAYS = 7;

// Shared by apps/web's public set-detail page (SSR loader) and apps/admin's
// dashboard (client-invoked, per-set picker) — two real consumers, not a
// speculative export. The same "sparse daily counts → dense day-by-day array
// → weekly sums" shape is also reused by apps/admin's admin-stats.ts for
// app-launch and push-subscriber growth trends.
export function fillDailyWindow(rows: { day: string; count: number }[], days: number): number[] {
  const map = new Map(rows.map((r) => [r.day, r.count]));
  const result: number[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    result.push(map.get(key) ?? 0);
  }
  return result;
}

export function bucketByWeek(daily: number[], bucketDays: number): number[] {
  const buckets: number[] = [];
  for (let i = 0; i < daily.length; i += bucketDays) {
    const sum = daily.slice(i, i + bucketDays).reduce((a, b) => a + b, 0);
    buckets.push(sum);
  }
  return buckets;
}

/**
 * The three countries with the most listens of a set, in lower case. Listens,
 * not rows: one long listen is stored as many segments.
 */
export async function readTopCountries(db: D1Database, setId: string): Promise<string[]> {
  const rows = await db
    .prepare(
      `SELECT country FROM plays
       WHERE set_id = ? AND country != 'unknown'
       GROUP BY country
       ORDER BY COUNT(DISTINCT COALESCE(session_id, 'legacy-' || id)) DESC, country
       LIMIT 3`,
    )
    .bind(setId)
    .all<{ country: string }>();
  return rows.results.map((r) => r.country.toLowerCase());
}

/** What a set's page shows of its listens; null when it has none. Throws when a read fails. */
export async function readSetStats(db: D1Database, setId: string): Promise<SetStats | null> {
  const [row, topCountries, daily] = await Promise.all([
    // COUNT(DISTINCT ...), not COUNT(*): `plays` has one row per ≥3s
    // LISTENING SEGMENT (sendPlay fires on pause/track-change/checkpoint),
    // not one row per play — see schema.sql's `session_id` comment for
    // the full mechanism and why the COALESCE fallback is safe for rows
    // that predate that column.
    db
      .prepare(
        `SELECT COUNT(DISTINCT COALESCE(session_id, 'legacy-' || id)) as play_count,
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
      }>(),
    readTopCountries(db, setId),
    // Same COUNT(DISTINCT ...) dedup as play_count above, applied per
    // day — a session spanning midnight counts once on each day it
    // touches, which is the right trend semantics (activity happened on
    // both days), not a double-count within either day.
    db
      .prepare(
        `SELECT DATE(started_at/1000, 'unixepoch') AS day,
                COUNT(DISTINCT COALESCE(session_id, 'legacy-' || id)) AS count
         FROM plays
         WHERE set_id = ?
           AND started_at >= (strftime('%s', 'now', '-${TREND_WINDOW_DAYS} days') * 1000)
         GROUP BY day
         ORDER BY day ASC`,
      )
      .bind(setId)
      .all<{ day: string; count: number }>(),
  ]);

  if (!row || row.play_count === 0) return null;

  const dailyDense = fillDailyWindow(daily.results, TREND_WINDOW_DAYS);

  return {
    playCount: row.play_count,
    totalSeconds: row.total_seconds,
    avgSeconds: avgSecondsPerPlay(row.total_seconds, row.play_count),
    countryCount: row.country_count,
    firstPlay: row.first_play,
    lastPlay: row.last_play,
    topCountries,
    weeklyPlays: bucketByWeek(dailyDense, TREND_BUCKET_DAYS),
  } satisfies SetStats;
}

export const fetchSetStats = createServerFn({ method: "GET" })
  .inputValidator(parseSetId)
  .handler(async ({ data: setId, context }) => {
    try {
      const cf = (context as unknown as Record<string, unknown>).cloudflare as
        | { env: { DB: D1Database } }
        | undefined;
      const db = cf?.env?.DB;
      if (!db) return null;

      return await readSetStats(db, setId);
    } catch {
      return null;
    }
  });
