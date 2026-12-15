import { createFileRoute } from "@tanstack/react-router";
import { isUniqueConstraintError, verifyUrlsExist } from "~/routes/api/sets";
import { roleFor } from "~/utils/accessRole";
import { extractAccessToken, verifyAccessJwt } from "~/utils/verifyAccessJwt";

// Restore-from-log, NOT soft delete: `admin_deleted_sets` stores every column
// needed to reconstruct a `sets` row, and R2 objects are never deleted — so a
// restore is just "read the log row, INSERT it back into `sets`, mark the log
// entry restored." This file's own logic needs nothing from
// `mergeSets`/`fetchUploadedSets`/`fetchSetById` or the snapshot generator —
// but those now read `admin_deleted_sets` themselves (the SSR-side tombstone
// check, see `fetchDeletedSetIds`), so setting `restored_at` here IS what
// tells them a set is live again. One-way: this route writes, it reads —
// nothing here needs to change for that to keep working.
//
// The public site reads `sets` live on every request, so a restored row is
// visible IMMEDIATELY — which is why the UI confirms plainly rather than
// relying on the Access gate alone (see SetsList.tsx's RestoreConfirmModal).
//
// Nested under `routes/api/sets/` rather than added as a 4th handler on the
// flat `routes/api/sets.ts` because `/api/sets/restore` is a genuinely
// different path; the two coexist with no collision.

type DeletedSetLogRow = {
  id: number;
  set_id: string;
  title: string;
  artist: string;
  date: string;
  dj_id: string | null;
  event_id: string | null;
  venue: string | null;
  description: string | null;
  duration: string | null;
  src: string;
  artwork: string | null;
  artwork_original_url: string | null;
  peaks: string | null;
  fine_peaks: string | null;
  size_bytes: number | null;
  created_at: number;
};

type RestoreOutcome = "restored" | "not_found" | "r2_missing" | "id_taken";

// Exported for unit tests — same convention as deleteSetWithAudit/updateSet
// in routes/api/sets.ts.
export async function restoreSetFromLog(db: D1Database, logId: number): Promise<RestoreOutcome> {
  const row = await db
    .prepare("SELECT * FROM admin_deleted_sets WHERE id = ? AND restored_at IS NULL")
    .bind(logId)
    .first<DeletedSetLogRow>();
  if (!row) return "not_found";

  // Only check URLs this row is actually recorded as having had. A NULL column
  // here was copied verbatim from the live `sets` row at delete time
  // (deleteSetWithAudit), not guessed at runtime, so it faithfully separates
  // "never had one" (legacy sets' null artwork_original_url — skip it) from
  // "had one, now gone" (a checked URL that 404s below — a genuine
  // r2_missing). `src` is NOT NULL in the schema and always checked.
  const urlsToCheck = [row.src];
  if (row.artwork_original_url !== null) urlsToCheck.push(row.artwork_original_url);
  if (row.peaks !== null) urlsToCheck.push(row.peaks);
  // Absent (not just null) on rows logged before the column existed.
  const finePeaks = row.fine_peaks ?? null;
  if (finePeaks !== null) urlsToCheck.push(finePeaks);

  if (!(await verifyUrlsExist(urlsToCheck))) return "r2_missing";

  const insertSet = db
    .prepare(
      "INSERT INTO sets (id, title, artist, date, dj_id, event_id, venue, description, duration, src, artwork, artwork_original_url, peaks, fine_peaks, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      row.set_id,
      row.title,
      row.artist,
      row.date,
      row.dj_id,
      row.event_id,
      row.venue,
      row.description,
      row.duration,
      row.src,
      row.artwork,
      row.artwork_original_url,
      row.peaks,
      finePeaks,
      row.size_bytes,
      // The log's ORIGINAL created_at, not Date.now() — a restore undoes a
      // mistake, it isn't a new upload, so the set goes back to its
      // original position in the catalogue's newest-first ordering rather
      // than jumping to the top as if just uploaded.
      row.created_at,
    );
  const markRestored = db
    .prepare("UPDATE admin_deleted_sets SET restored_at = ? WHERE id = ?")
    .bind(Date.now(), row.id);

  try {
    // Same atomicity reasoning as deleteSetWithAudit's db.batch(): if
    // markRestored failed independently after a successful insertSet, the
    // log would wrongly keep showing "not yet restored," and a second
    // attempt would just 409 against the row that now already exists.
    // Batching means a failure here leaves BOTH uncommitted — a clean
    // retry, no orphaned state either direction.
    await db.batch([insertSet, markRestored]);
  } catch (e) {
    if (isUniqueConstraintError(e)) return "id_taken";
    throw e;
  }

  return "restored";
}

export const Route = createFileRoute("/api/sets/restore")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        const cf = (context as unknown as Record<string, unknown>).cloudflare as
          | {
              env: {
                DB: D1Database;
                CF_ACCESS_TEAM_DOMAIN?: string;
                CF_ACCESS_AUD?: string;
                ADMIN_EMAILS?: string;
              };
            }
          | undefined;
        const env = cf?.env;

        const teamDomain = env?.CF_ACCESS_TEAM_DOMAIN;
        const aud = env?.CF_ACCESS_AUD;
        if (!teamDomain || !aud) return new Response(null, { status: 401 });
        const token = extractAccessToken(request);
        if (!token) return new Response(null, { status: 401 });
        const identity = await verifyAccessJwt(token, { teamDomain, aud });
        if (!identity) return new Response(null, { status: 401 });
        // Only the collective does this; a door-only person gets the same
        // plain 404 server.ts answers on this path.
        if (roleFor(identity.email, env?.ADMIN_EMAILS) !== "admin") {
          return new Response(null, { status: 404 });
        }

        let logId: number | null;
        try {
          const parsed = (await request.json()) as Record<string, unknown>;
          logId = typeof parsed.id === "number" && Number.isFinite(parsed.id) ? parsed.id : null;
        } catch {
          logId = null;
        }
        if (logId === null) return new Response(null, { status: 400 });

        const db = env?.DB;
        if (!db) return new Response(null, { status: 503 });

        const outcome = await restoreSetFromLog(db, logId);
        switch (outcome) {
          case "not_found":
            return Response.json(
              {
                error: "not_found",
                message: "This deletion record no longer exists or was already restored.",
              },
              { status: 404 },
            );
          case "r2_missing":
            return Response.json(
              {
                error: "r2_missing",
                message:
                  "The original audio/artwork/peaks files are no longer in storage — this set can't be restored.",
              },
              { status: 422 },
            );
          case "id_taken":
            return Response.json(
              {
                error: "id_taken",
                message:
                  "A set with this id already exists — restore is blocked to avoid overwriting it.",
              },
              { status: 409 },
            );
          case "restored":
            return Response.json({ restored: true }, { status: 200 });
        }
      },
    },
  },
});
