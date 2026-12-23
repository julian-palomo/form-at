import { createFileRoute } from "@tanstack/react-router";
import { isKnownSetId } from "~/data/sets";
import {
  type TapPlace,
  type TrackableEventType,
  isTapPlace,
  isTrackableEventType,
} from "~/utils/trackableEvents";

// Wire shape is snake_case (event_type / set_id / is_standalone) rather
// than this codebase's usual camelCase JSON body — deliberate, matching the
// design decided this week. `api/signal.ts`'s camelCase body is untouched;
// the two endpoints intentionally don't share a casing convention.
type EventBody = {
  eventType: TrackableEventType;
  setId: string | null;
  isStandalone: boolean;
  place: TapPlace | null;
};

const MAX_STR = 200;

// Exported for unit tests — same "export pure logic" convention as
// `canFetchPlaybackBytes` / `classifyDownloadFailure` elsewhere in this repo.
// `api/signal.ts`'s own `validate` predates that convention and isn't
// exported; not fixing that pre-existing gap here, out of scope.
//
// `async` because the set_id existence check is `isKnownSetId`, which
// reads `sets` only on a snapshot miss or for a deleted id (see the
// precedence comment on `resolveKnownSet` in ~/data/sets.ts). `db` is threaded in from the
// handler rather than read here, so this stays a plain, directly-testable
// function against a fake D1 — same convention as `getAllSetsWithFallback`.
export async function validate(
  raw: unknown,
  db: D1Database | undefined,
): Promise<EventBody | null> {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;

  // Reject anything not on the allowlist — this is the guard against the
  // table quietly becoming a dumping ground for arbitrary strings.
  if (typeof r.event_type !== "string" || !isTrackableEventType(r.event_type)) return null;
  if (typeof r.is_standalone !== "boolean") return null;

  // set_id is optional — only set-level actions send one (save_click,
  // share_click and the story_* events; the allowlist's comments say which),
  // but validation doesn't hard-couple which event_types are allowed to send
  // it; any event_type MAY include a set_id, and if it does, it must
  // resolve to a real set (same anti-spam rule as `api/signal.ts`).
  let setId: string | null = null;
  if (r.set_id !== undefined && r.set_id !== null) {
    if (typeof r.set_id !== "string" || r.set_id.length === 0 || r.set_id.length > MAX_STR) {
      return null;
    }
    if (!(await isKnownSetId(db, r.set_id))) return null;
    setId = r.set_id;
  }

  // place is optional: only a share or a save tap sends one. A value outside
  // the list rejects the whole event, like an unknown event_type.
  let place: TapPlace | null = null;
  if (r.place !== undefined && r.place !== null) {
    if (typeof r.place !== "string" || !isTapPlace(r.place)) return null;
    place = r.place;
  }

  return { eventType: r.event_type, setId, isStandalone: r.is_standalone, place };
}

// Exported so a test runs this statement against the real schema: the handler
// below swallows every error, so a column missing from the table would
// otherwise lose every event without a sign.
export async function insertEvent(db: D1Database, body: EventBody, now: number): Promise<void> {
  await db
    .prepare(
      "INSERT INTO events (event_type, set_id, is_standalone, created_at, place) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(body.eventType, body.setId, body.isStandalone ? 1 : 0, now, body.place)
    .run();
}

export const Route = createFileRoute("/api/event")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        try {
          const cf = (context as unknown as Record<string, unknown>).cloudflare as
            | { env: { DB: D1Database } }
            | undefined;
          const db = cf?.env?.DB;

          const body = await validate(await request.json(), db);
          // Always 204 — don't leak what we accepted/rejected to potential abusers.
          if (!body) return new Response(null, { status: 204 });

          if (db) await insertEvent(db, body, Date.now());
        } catch {
          // analytics must never break the app
        }
        return new Response(null, { status: 204 });
      },
    },
  },
});
