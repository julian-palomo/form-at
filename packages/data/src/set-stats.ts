import { createServerFn } from "@tanstack/react-start";
import { readSetDailyListens, readSetTotals, readTopCountries } from "./listens";
import { parseSetId } from "./r2Keys";

export type SetStats = {
  playCount: number;
  totalSeconds: number;
  /** Listening per play, over the listens that count (avgSecondsPerPlay). */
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
 * Seconds listened per play: the time of the listens that count (their
 * `countedSeconds`) ÷ how many they are. Never an
 * AVG over `plays` rows: a row is one listening SEGMENT (a pause or a
 * checkpoint starts a new one), so that average is well short of a play. Rows from before session_id existed still count as one play each,
 * so older sets read low by however often their listeners paused. 0 with no
 * plays.
 */
export function avgSecondsPerPlay(countedSeconds: number, plays: number): number {
  return plays > 0 ? Math.round(countedSeconds / plays) : 0;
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

/** What a set's page shows of its listens; null when none counts. Throws when a read fails. */
export async function readSetStats(db: D1Database, setId: string): Promise<SetStats | null> {
  const [totals, topCountries, daily] = await Promise.all([
    readSetTotals(db, setId),
    readTopCountries(db, setId),
    readSetDailyListens(db, setId, TREND_WINDOW_DAYS),
  ]);
  if (totals.listens === 0) return null;

  return {
    playCount: totals.listens,
    totalSeconds: totals.seconds,
    avgSeconds: avgSecondsPerPlay(totals.countedSeconds, totals.listens),
    countryCount: totals.countries,
    firstPlay: totals.firstPlay,
    lastPlay: totals.lastPlay,
    topCountries,
    weeklyPlays: bucketByWeek(fillDailyWindow(daily, TREND_WINDOW_DAYS), TREND_BUCKET_DAYS),
  };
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
