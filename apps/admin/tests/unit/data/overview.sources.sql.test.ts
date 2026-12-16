// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { readVisitSources } from "~/data/overview";
import { overviewPeriod } from "~/utils/period";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// The visit sources read against real SQLite built from apps/web/schema.sql.

const DAY = 86_400_000;
const NOW = new Date("2026-12-16T12:00:00Z");
const period = overviewPeriod(NOW);
// Counting started before the last four weeks, so the window is those weeks.
const LONG_AGO = period.midMs - 10 * DAY;
const INSIDE = period.midMs + DAY;

let db: TestD1;

function arrive(ref: string | null, host: string | null, at = INSIDE) {
  db.raw
    .prepare(
      "INSERT INTO visit_sources (ref, referrer_host, landing, created_at) VALUES (?, ?, 'home', ?)",
    )
    .run(ref, host, at);
}

beforeEach(() => {
  db = createTestD1();
});

describe("readVisitSources on SQLite", () => {
  it("counts arrivals by tag, by host and as direct", async () => {
    arrive(null, null, LONG_AGO);
    arrive("ig-bio", null);
    arrive("ig-bio", null);
    arrive(null, "ra.co");
    arrive(null, null);
    arrive(null, null);
    arrive(null, null);
    const result = await readVisitSources(db, period, NOW);
    expect(result.kind).toBe("whole");
    expect(result.sources).toEqual([
      { label: "Direct", count: 3 },
      { label: "Instagram bio", count: 2 },
      { label: "ra.co", count: 1 },
    ]);
  });

  it("counts a tagged arrival under its tag whether or not a site linked it", async () => {
    arrive(null, null, LONG_AGO);
    arrive("ig-bio", null);
    arrive("ig-bio", "l.instagram.com");
    arrive("ig-bio", "instagram.com");
    const result = await readVisitSources(db, period, NOW);
    expect(result.sources).toEqual([{ label: "Instagram bio", count: 3 }]);
  });

  it("takes the first instant of the window and leaves out its last", async () => {
    arrive(null, null, LONG_AGO);
    arrive("at-start", null, period.midMs);
    arrive("before-start", null, period.midMs - 3_600_000);
    arrive("at-end", null, period.endMs);
    const result = await readVisitSources(db, period, NOW);
    expect(result.sources).toEqual([{ label: "at-start", count: 1 }]);
  });

  it("shows what arrived so far while no whole week has been counted", async () => {
    const today = Date.UTC(2026, 11, 16, 9);
    arrive("qr-poster", null, today);
    arrive(null, null, today);
    const result = await readVisitSources(db, period, NOW);
    expect(result.kind).toBe("soFar");
    expect(result.sinceDay).toBe("2026-12-16");
    expect(result.sources.map((source) => source.label).sort()).toEqual(["Direct", "Poster QR"]);
  });

  it("is an empty so-far list when nothing was ever stored", async () => {
    expect(await readVisitSources(db, period, NOW)).toEqual({
      sources: [],
      kind: "soFar",
      sinceDay: null,
    });
  });
});
