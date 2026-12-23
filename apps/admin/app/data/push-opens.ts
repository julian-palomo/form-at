// The Push page's reads: how many devices a push reaches, and what each recent
// push was followed by (its push opens and the listens started after it
// against those before it). Read-only.
import { createServerFn } from "@tanstack/react-start";
import { assertAdminRole } from "~/utils/accessRole";
import { type LinkMeasure, linkMeasure, pushWindow } from "~/utils/pushWindow";
import { orNull } from "./overview";
import { fetchRecentPushSends } from "./push-sends";
import { SAMPLE_DEVICE_COUNT, samplePushResults } from "./sample-push";

/** How many of the most recent pushes the page shows. */
const RECENT_PUSHES = 10;

export type PushMeasure = LinkMeasure | "same-hour";

export type PushResult = {
  sentAt: number;
  sentByEmail: string;
  title: string;
  /** Devices the push reached. */
  sentCount: number;
  failedCount: number;
  deadRemovedCount: number;
  /** "yes", or why this push's opens cannot be counted. */
  measure: PushMeasure;
  /** Its hours are still running. */
  open: boolean;
  /** The hours the listens are counted over, after and before. */
  hours: number;
  /** Arrivals tagged `push` in its hours; null when they cannot be counted. */
  pushOpens: number | null;
  listensAfter: number;
  listensBefore: number;
};

async function countPushOpens(db: D1Database, fromMs: number, toMs: number): Promise<number> {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM visit_sources WHERE ref = 'push' AND created_at >= ? AND created_at < ?",
    )
    .bind(fromMs, toMs)
    .first<{ n: number }>();
  if (!row) throw new Error("visit_sources count returned no row");
  return row.n;
}

// A listen belongs to the moment of its first segment: one already going when
// the push went out has segments on both sides of it.
async function countListens(db: D1Database, fromMs: number, toMs: number): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n
       FROM (SELECT MIN(started_at) AS first FROM plays
             GROUP BY COALESCE(session_id, 'legacy-' || id))
       WHERE first >= ? AND first < ?`,
    )
    .bind(fromMs, toMs)
    .first<{ n: number }>();
  if (!row) throw new Error("plays count returned no row");
  return row.n;
}

/**
 * The most recent pushes, newest first, each with what followed it. Listens
 * are counted for every push; push opens only where the link stores them.
 */
export async function readPushResults(db: D1Database, now: Date): Promise<PushResult[]> {
  const sends = await fetchRecentPushSends(db, RECENT_PUSHES);
  return Promise.all(
    sends.map(async (send, index): Promise<PushResult> => {
      // Newest first, so the pushes sent after this one are those before it,
      // the nearest last.
      const later = sends.slice(0, index);
      const next = later.at(-1);
      const nextTagged = later.reverse().find((other) => linkMeasure(other.url) === "yes");
      const window = pushWindow(
        send.sentAt,
        next?.sentAt ?? null,
        now.getTime(),
        nextTagged?.sentAt ?? null,
      );
      const link = linkMeasure(send.url);
      const measure: PushMeasure =
        link === "yes" && window.opensToMs <= window.opensFromMs ? "same-hour" : link;
      const [pushOpens, listensAfter, listensBefore] = await Promise.all([
        measure === "yes" ? countPushOpens(db, window.opensFromMs, window.opensToMs) : null,
        countListens(db, send.sentAt, window.listensToMs),
        countListens(db, window.beforeFromMs, send.sentAt),
      ]);
      return {
        sentAt: send.sentAt,
        sentByEmail: send.sentByEmail,
        title: send.title,
        sentCount: send.sentCount,
        failedCount: send.failedCount,
        deadRemovedCount: send.deadRemovedCount,
        measure,
        open: window.open,
        hours: window.hours,
        pushOpens,
        listensAfter,
        listensBefore,
      };
    }),
  );
}

export type PushPageData = {
  /** How many devices a push reaches; null when it couldn't be read, never a 0. */
  subscriberCount: number | null;
  /** Null when the results couldn't be read: the page says so, never a 0. */
  results: PushResult[] | null;
  isSampleData: boolean;
};

/** How many devices have notifications on. A COUNT always answers one row, so none is a failed read. */
export async function readDeviceCount(db: D1Database): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM push_subscriptions")
    .first<{ n: number }>();
  if (!row) throw new Error("push_subscriptions count returned no row");
  return row.n;
}

/** The page from D1, each half read on its own: one failing leaves the other. */
export async function readPushPage(db: D1Database, now: Date): Promise<PushPageData> {
  const [subscriberCount, results] = await Promise.all([
    orNull(() => readDeviceCount(db)),
    orNull(() => readPushResults(db, now)),
  ]);
  return { subscriberCount, results, isSampleData: false };
}

// The Push page's loader data. With no D1 outside Cloudflare (local dev, e2e)
// the count and the results are sample data; with a Cloudflare env and no D1
// both are null, never a fake. The send itself is the POST handler in
// routes/api/send-push.ts.
export const fetchPushPage = createServerFn({ method: "GET" }).handler(
  async ({ context }): Promise<PushPageData> => {
    assertAdminRole(context);
    const cf = (context as unknown as Record<string, unknown>).cloudflare as
      | { env: { DB?: D1Database }; hasCloudflareEnv: boolean }
      | undefined;
    const now = new Date();
    const db = cf?.env?.DB;
    if (!db) {
      const sample = !cf?.hasCloudflareEnv;
      return {
        subscriberCount: sample ? SAMPLE_DEVICE_COUNT : null,
        results: sample ? samplePushResults(now) : null,
        isSampleData: sample,
      };
    }
    return readPushPage(db, now);
  },
);
