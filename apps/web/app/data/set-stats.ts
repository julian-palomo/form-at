import { readListenTotals } from "@form-at/data/listens";
import { createServerFn } from "@tanstack/react-start";
import { SAMPLE_OVERALL_STATS } from "./sample-stats";

// fetchOverallStats has exactly one consumer (this app's /sets listing page), so
// it stays local rather than moving to @form-at/data/set-stats. Nothing is
// re-exported from here — consumers of `fetchSetStats`/`SetStats` import
// `@form-at/data/set-stats` directly.
export type OverallStats = {
  totalPlays: number;
  totalSeconds: number;
  countryCount: number;
  isSampleData: boolean;
};

// `hasCloudflareEnv` (set by server.ts from the raw `env` argument, before it
// gets coalesced to `{}`) tells apart "no D1 binding because we're not
// running under Cloudflare at all" (plain `vite dev`/e2e — safe to fake) from
// "no D1 binding despite a real Cloudflare env" (a real deployment mid-setup,
// or D1 genuinely down — must stay honest, never show sample data there).
// Extracted as its own function, mirroring apps/admin's
// pickStatsForMissingDb, so it's directly unit-testable without going
// through createServerFn.
export function pickStatsForMissingDb(hasCloudflareEnv: boolean | undefined): OverallStats | null {
  return hasCloudflareEnv ? null : SAMPLE_OVERALL_STATS;
}

/** The site's totals over every listen; null when there is none. Throws when the read fails. */
export async function readOverallStats(db: D1Database): Promise<OverallStats | null> {
  const { listens, seconds, countries } = await readListenTotals(db);
  if (listens === 0) return null;
  return {
    totalPlays: listens,
    totalSeconds: seconds,
    countryCount: countries,
    isSampleData: false,
  };
}

export const fetchOverallStats = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  try {
    const cf = (context as unknown as Record<string, unknown>).cloudflare as
      | { env: { DB: D1Database }; hasCloudflareEnv: boolean }
      | undefined;
    const db = cf?.env?.DB;
    if (!db) return pickStatsForMissingDb(cf?.hasCloudflareEnv);

    return await readOverallStats(db);
  } catch {
    return null;
  }
});
