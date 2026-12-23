import { isValidSetId } from "@form-at/data/r2Keys";
import { readSetStats } from "@form-at/data/set-stats";
import { createFileRoute } from "@tanstack/react-router";
import { pickStatsForMissingDb, readOverallStats } from "~/data/set-stats";
import { sharedRead } from "~/utils/sharedRead";

const SHARED_SECONDS = 10;

/**
 * The public figures: every set's together, or one's with `?set=<id>`. Null
 * means there are none; a read that fails is a 503, never a null.
 *
 * A plain route and not a server function because the service worker answers
 * a `GET` to `/_serverFn/*` with the previous response, which would leave these
 * figures one read behind.
 */
export async function answerFigures(
  request: Request,
  { db, hasCloudflareEnv }: { db: D1Database | undefined; hasCloudflareEnv: boolean },
): Promise<Response> {
  const { origin, searchParams } = new URL(request.url);
  const setId = searchParams.get("set");
  if (setId !== null && !isValidSetId(setId)) return new Response(null, { status: 400 });

  if (!db) {
    if (hasCloudflareEnv) return new Response(null, { status: 503 });
    return Response.json(setId === null ? pickStatsForMissingDb(false) : null);
  }

  // Only the part that changes the answer is in the key.
  const key = new URL("/api/figures", origin);
  if (setId !== null) key.searchParams.set("set", setId);
  try {
    return await sharedRead(key, SHARED_SECONDS, () =>
      setId === null ? readOverallStats(db) : readSetStats(db, setId),
    );
  } catch {
    return new Response(null, { status: 503 });
  }
}

export const Route = createFileRoute("/api/figures")({
  server: {
    handlers: {
      GET: ({ request, context }) => {
        const cf = (context as unknown as Record<string, unknown>).cloudflare as
          | { env: { DB?: D1Database }; hasCloudflareEnv: boolean }
          | undefined;
        return answerFigures(request, {
          db: cf?.env?.DB,
          hasCloudflareEnv: cf?.hasCloudflareEnv ?? false,
        });
      },
    },
  },
});
