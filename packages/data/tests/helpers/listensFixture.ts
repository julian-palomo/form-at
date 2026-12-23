import type { TestD1 } from "./sqliteD1";

const DAY_MS = 86_400_000;

/** Noon UTC, `days` days before today: far from any midnight. */
export function noonDaysAgo(days: number): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12) - days * DAY_MS;
}

type Segment = {
  set: string;
  session: string | null;
  at: number;
  seconds: number;
  country?: string;
  saved?: 0 | 1 | null;
  end?: number | null;
};

/**
 * One set of rows that touches every rule a listen has: several segments, no
 * session, saved and not, an unknown country, a midnight in between, a row
 * older than any window, and a set the catalogue doesn't hold.
 */
export function seedListens(db: TestD1): void {
  const midnight = noonDaysAgo(20) + DAY_MS / 2;
  const segments: Segment[] = [
    { set: "set-002-til", session: "long", at: noonDaysAgo(30), seconds: 120, country: "GB" },
    { set: "set-002-til", session: "long", at: noonDaysAgo(30) + 120_000, seconds: 120, saved: 1 },
    { set: "set-002-til", session: "long", at: noonDaysAgo(30) + 240_000, seconds: 45, end: 285 },
    { set: "set-002-til", session: "night", at: midnight - 60_000, seconds: 60, country: "ES" },
    { set: "set-002-til", session: "night", at: midnight + 60_000, seconds: 90, country: "ES" },
    { set: "set-002-til", session: null, at: noonDaysAgo(50), seconds: 30, saved: null },
    { set: "set-002-til", session: null, at: noonDaysAgo(50) + 1_000, seconds: 40, saved: null },
    { set: "set-002-til", session: "ancient", at: noonDaysAgo(90), seconds: 600, country: "DE" },
    { set: "not-in-the-catalogue", session: "gone", at: noonDaysAgo(25), seconds: 300, saved: 1 },
    { set: "not-in-the-catalogue", session: "today", at: noonDaysAgo(0), seconds: 10, end: 10 },
  ];
  const insert = db.raw.prepare(
    `INSERT INTO plays (set_id, set_title, set_artist, country, started_at, listened_seconds, is_offline, session_id, end_position)
     VALUES (?, 'Title', 'Artist', ?, ?, ?, ?, ?, ?)`,
  );
  for (const {
    set,
    session,
    at,
    seconds,
    country = "unknown",
    saved = 0,
    end = null,
  } of segments) {
    insert.run(set, country, at, seconds, saved, session, end);
  }
}
