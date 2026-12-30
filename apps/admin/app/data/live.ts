// What the Overview's live block reads: today and this week so far, and what
// is going on now, read again every 30 seconds while the page is open. `events`
// and `visit_sources` are read through an index. `plays` is read whole, because
// a listen is judged on all its seconds. Only counts leave the server. The
// last number is how many times `/api/collect` couldn't store something.
//
// Each source stands on its own: one that can't be read is null, never 0.
import { utcDay } from "@form-at/data/intake";
import { sumProblemsSince } from "@form-at/data/intakeProblems";
import {
  countListensSince,
  readLastSegmentAt,
  readListeningBySetBetween,
  readMostListenedSets,
} from "@form-at/data/listens";
import { getSet } from "@form-at/data/sets";
import { createServerFn } from "@tanstack/react-start";
import { assertAdminRole } from "~/utils/accessRole";
import { liveBounds } from "~/utils/period";
import { orNull } from "./overview";
import { sampleLive } from "./sample-overview";

/** A listen is going on while its last segment is this recent: a checkpoint
 *  comes every two minutes, so one that is still playing never drops out. */
const GOING_ON_MS = 3 * 60_000;

export type SoFar = { today: number; week: number };

export type Live = {
  /** The server's time of the read; `lastStoredAt` is on the same clock. */
  readAt: number;
  now: { goingOn: number; lastStoredAt: number | null } | null;
  listening: { listens: SoFar; seconds: SoFar } | null;
  arrivals: SoFar | null;
  appOpens: SoFar | null;
  /** The sets most listened to today, first the most listened. */
  setsToday: { setId: string; name: string; seconds: number }[] | null;
  /** The times storing went wrong in the last seven UTC days, today included. */
  intakeProblems: number | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

async function readListeningSoFar(
  db: D1Database,
  fromMs: number,
  toMs: number,
): Promise<{ listens: number; seconds: number }> {
  const sets = await readListeningBySetBetween(db, fromMs, toMs);
  return {
    listens: sets.reduce((total, set) => total + set.listens, 0),
    seconds: sets.reduce((total, set) => total + set.seconds, 0),
  };
}

// Rows of a table since the day and the week started. `rows` is SQL written
// here, never a value.
async function countSoFar(
  db: D1Database,
  rows: string,
  dayMs: number,
  weekMs: number,
): Promise<SoFar> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS week, COALESCE(SUM(created_at >= ?), 0) AS today
       FROM ${rows} created_at >= ?`,
    )
    .bind(dayMs, weekMs)
    .first<SoFar>();
  if (!row) throw new Error("live count returned no row");
  return { today: row.today, week: row.week };
}

export async function readLive(db: D1Database, now: Date): Promise<Live> {
  const readAt = now.getTime();
  const { dayMs, weekMs } = liveBounds(now);
  // A segment stored in this same millisecond is in.
  const toMs = readAt + 1;
  const [nowRead, listening, arrivals, appOpens, setsToday, intakeProblems] = await Promise.all([
    orNull(async () => {
      const [goingOn, lastStoredAt] = await Promise.all([
        countListensSince(db, readAt - GOING_ON_MS),
        readLastSegmentAt(db),
      ]);
      return { goingOn, lastStoredAt };
    }),
    orNull(async () => {
      const [today, week] = await Promise.all([
        readListeningSoFar(db, dayMs, toMs),
        readListeningSoFar(db, weekMs, toMs),
      ]);
      return {
        listens: { today: today.listens, week: week.listens },
        seconds: { today: today.seconds, week: week.seconds },
      };
    }),
    orNull(() => countSoFar(db, "visit_sources WHERE", dayMs, weekMs)),
    orNull(() => countSoFar(db, "events WHERE event_type = 'app_launch' AND", dayMs, weekMs)),
    orNull(async () => {
      const sets = await readMostListenedSets(db, dayMs, toMs);
      return sets.map(({ setId, storedTitle, storedArtist, seconds }) => {
        const set = getSet(setId);
        return {
          setId,
          name: `${set?.artist ?? storedArtist} · ${set?.title ?? storedTitle}`,
          seconds,
        };
      });
    }),
    orNull(() => sumProblemsSince(db, utcDay(readAt - 6 * DAY_MS))),
  ]);
  return { readAt, now: nowRead, listening, arrivals, appOpens, setsToday, intakeProblems };
}

/**
 * A new read over the one before: a source that couldn't be read this time
 * keeps what it last said, and `isComplete` is false.
 */
export function keepLastRead(
  previous: Live | null,
  next: Live,
): { data: Live; isComplete: boolean } {
  return {
    data: {
      readAt: next.readAt,
      now: next.now ?? previous?.now ?? null,
      listening: next.listening ?? previous?.listening ?? null,
      arrivals: next.arrivals ?? previous?.arrivals ?? null,
      appOpens: next.appOpens ?? previous?.appOpens ?? null,
      setsToday: next.setsToday ?? previous?.setsToday ?? null,
      intakeProblems: next.intakeProblems ?? previous?.intakeProblems ?? null,
    },
    isComplete: Object.values(next).every((source) => source !== null),
  };
}

export const fetchLive = createServerFn({ method: "GET" }).handler(
  async ({ context }): Promise<Live | null> => {
    assertAdminRole(context);
    const cf = (context as unknown as Record<string, unknown>).cloudflare as
      | { env: { DB?: D1Database }; hasCloudflareEnv: boolean }
      | undefined;
    const db = cf?.env?.DB;
    const now = new Date();
    if (!db) return cf?.hasCloudflareEnv ? null : sampleLive(now);
    return readLive(db, now);
  },
);
