import { insertSegment } from "@form-at/data/listens";
import { createFileRoute } from "@tanstack/react-router";
import { resolveKnownSet } from "~/data/sets";
import { maxListenedSecondsForDuration } from "~/utils/playTracking";

type TrackBody = {
  setId: string;
  setTitle: string;
  setArtist: string;
  listenedSeconds: number;
  // Whether the SW served these bytes from IDB (standalone + saved) vs the
  // network — see `wasServedFromIdb` in `store/playerSlice.ts` for the exact
  // signal this mirrors. `null` covers rows from before this field existed
  // AND any cached client still posting the old payload shape during a deploy
  // rollout window (the user-consented update flow means old JS can
  // legitimately keep running for a while) — optional by design, not a
  // reason to drop an otherwise-valid play record.
  isOffline: boolean | null;
  // Client-generated id shared by every segment beacon within one
  // continuous engagement with a track (see useAudioPlayer.ts's
  // listenIdsRef and schema.sql's session_id comment) — lets a read-time
  // COUNT(DISTINCT ...) collapse those segments back into one real
  // play. Same optional-by-design tri-state as isOffline: null for rows
  // predating this field, a stale rollout-window client, or anything that
  // fails validation below — never a reason to drop the row.
  sessionId: string | null;
  // How far into the set, in whole seconds, the listener was when this
  // segment ended. The same optional tri-state as the two above: null when
  // the client sent none or sent something that can't be a position in this
  // set, and never a reason to drop the row.
  endPosition: number | null;
};

// Defense in depth — the client already filters <3s and caps at the
// track's own duration, or MAX_LISTENED_SECONDS when that isn't cached yet
// (see useAudioPlayer.ts's sendPlay), but a bot can hit this endpoint
// directly with anything, and a stale cached client mid-rollout might
// predate the client-side cap entirely. Drop rows that would inflate stats
// or fill D1 with garbage — see maxListenedSecondsForDuration
// (~/utils/playTracking.ts) for the per-set ceiling applied below.
const MIN_LISTENED = 3;
const MAX_STR = 200;

// Exported, matching `api/event.ts`'s convention. `async` because the setId
// existence check is `resolveKnownSet`, which
// reads `sets` only on a snapshot miss or for a deleted id (see the precedence comment on
// `resolveKnownSet` in ~/data/sets.ts). `db` is threaded in from the handler
// rather than read here, so this stays a plain, directly-testable function.
export async function validate(
  raw: unknown,
  db: D1Database | undefined,
): Promise<TrackBody | null> {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.setId !== "string" || r.setId.length === 0 || r.setId.length > MAX_STR) return null;
  if (typeof r.setTitle !== "string" || r.setTitle.length === 0) return null;
  if (typeof r.setArtist !== "string" || r.setArtist.length === 0) return null;
  if (typeof r.listenedSeconds !== "number" || !Number.isFinite(r.listenedSeconds)) return null;
  // setId must match a known set — blocks fake-ID spam against the stats table
  const knownSet = await resolveKnownSet(db, r.setId);
  if (!knownSet) return null;
  const seconds = Math.floor(r.listenedSeconds);
  const maxListened = maxListenedSecondsForDuration(knownSet.duration);
  if (seconds < MIN_LISTENED || seconds > maxListened) return null;
  const isOffline = typeof r.isOffline === "boolean" ? r.isOffline : null;
  const sessionId =
    typeof r.sessionId === "string" && r.sessionId.length > 0 && r.sessionId.length <= MAX_STR
      ? r.sessionId
      : null;
  const endPosition =
    typeof r.endPosition === "number" &&
    Number.isFinite(r.endPosition) &&
    r.endPosition >= 0 &&
    r.endPosition <= maxListened
      ? Math.floor(r.endPosition)
      : null;
  return {
    setId: r.setId,
    setTitle: r.setTitle.slice(0, MAX_STR),
    setArtist: r.setArtist.slice(0, MAX_STR),
    listenedSeconds: seconds,
    isOffline,
    sessionId,
    endPosition,
  };
}

export const Route = createFileRoute("/api/signal")({
  server: {
    handlers: {
      // 204 says stored, or refused for good. 503 says not stored this time: no
      // database, or a read or a write that failed. The queue's replay keeps
      // its entry on a 503; a first try sent with `sendBeacon` never sees it.
      POST: async ({ request, context }) => {
        const cf = (context as unknown as Record<string, unknown>).cloudflare as
          | { env: { DB: D1Database } }
          | undefined;
        const db = cf?.env?.DB;
        const raw: unknown = await request.json().catch(() => null);
        if (!db) return new Response(null, { status: 503 });
        try {
          const body = await validate(raw, db);
          // The answer doesn't say what was refused.
          if (!body) return new Response(null, { status: 204 });
          const country =
            (request as unknown as { cf?: { country?: string } }).cf?.country ?? "unknown";
          await insertSegment(db, {
            setId: body.setId,
            setTitle: body.setTitle,
            setArtist: body.setArtist,
            country,
            startedAt: Date.now(),
            listenedSeconds: body.listenedSeconds,
            isOffline: body.isOffline,
            sessionId: body.sessionId,
            endPosition: body.endPosition,
          });
        } catch {
          return new Response(null, { status: 503 });
        }
        return new Response(null, { status: 204 });
      },
    },
  },
});
