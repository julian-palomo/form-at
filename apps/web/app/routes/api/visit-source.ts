import { createFileRoute } from "@tanstack/react-router";
import { isKnownSetId } from "~/data/sets";
import { type VisitSource, landingOf, parseRefTag, parseReferrerHost } from "~/utils/visitSource";

// Records where a visit came from, one row per new arrival (see
// utils/visitSource.ts). The endpoint is public, so every field is checked
// again here: the row holds a tag, a host and a label, or isn't written.

const HOUR_MS = 60 * 60 * 1000;

/**
 * Narrows what the browser sent to a visit source, or null when there is
 * nothing worth a row. An invalid tag is dropped on its own. No host at all
 * (null or missing) with no valid tag is a direct arrival. A host that was
 * sent but isn't one to store (the site's own, the payment page, not a host)
 * is dropped, and without a valid tag so is the row: that visitor didn't
 * arrive directly. The landing is rebuilt from the label, so
 * anything that isn't one of the known labels is stored as `other`, and a
 * set's page is kept only for a set that exists.
 */
export async function validate(
  raw: unknown,
  db: D1Database | undefined,
): Promise<VisitSource | null> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;

  const ref = parseRefTag(r.ref);
  const referrerHost = parseReferrerHost(r.referrerHost);
  const hostSent = r.referrerHost !== null && r.referrerHost !== undefined;
  if (ref === null && referrerHost === null && hostSent) return null;

  let landing = "other";
  if (typeof r.landing === "string" && r.landing.length <= 200) {
    const label = landingOf(r.landing === "home" ? "/" : `/${r.landing}`);
    if (label === r.landing) {
      const setId = label.startsWith("sets/") ? label.slice("sets/".length) : null;
      landing = setId !== null && !(await isKnownSetId(db, setId)) ? "sets" : label;
    }
  }
  return { ref, referrerHost, landing };
}

export const Route = createFileRoute("/api/visit-source")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        try {
          const cf = (context as unknown as Record<string, unknown>).cloudflare as
            | { env: { DB: D1Database } }
            | undefined;
          const db = cf?.env?.DB;

          const body = await validate(await request.json(), db);
          // Always 204: the answer doesn't say what was accepted.
          if (!body) return new Response(null, { status: 204 });

          if (db) {
            await db
              .prepare(
                "INSERT INTO visit_sources (ref, referrer_host, landing, created_at) VALUES (?, ?, ?, ?)",
              )
              // To the hour: a row can't then be matched by its time to a play
              // or an event written in the same moment.
              .bind(
                body.ref,
                body.referrerHost,
                body.landing,
                Math.floor(Date.now() / HOUR_MS) * HOUR_MS,
              )
              .run();
          }
        } catch {
          // analytics must never break the app
        }
        return new Response(null, { status: 204 });
      },
    },
  },
});
