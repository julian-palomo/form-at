import { sets as staticSnapshot } from "@form-at/data/sets";
import { describe, expect, it } from "vitest";
import {
  getAllSetsLive,
  getAllSetsWithFallback,
  getSetByIdWithFallback,
  isKnownSetId,
} from "~/data/sets";

// Covers the D1-error → snapshot-only fallback: simulate a D1 failure, expect
// a snapshot-only render. createServerFn's own
// wrapping can't be invoked directly in a plain unit test, so the fallback
// logic lives in these two plain functions instead (see ~/data/sets.ts) —
// tested here with a fake D1, same pattern as packages/data/tests/unit/sets.test.ts.

type FakeRoute = { match: RegExp; all?: unknown[]; first?: unknown; throws?: boolean };

function createFakeD1(routes: FakeRoute[]): D1Database {
  return {
    prepare: (sql: string) => {
      const route = routes.find((r) => r.match.test(sql));
      if (!route) throw new Error(`No fake D1 route matched SQL:\n${sql}`);
      const statement = {
        bind: () => statement,
        first: async <T>() => {
          if (route.throws) throw new Error("simulated D1 failure");
          return (route.first ?? null) as T | null;
        },
        all: async <T>() => {
          if (route.throws) throw new Error("simulated D1 failure");
          return { results: (route.all ?? []) as T[] };
        },
      };
      return statement;
    },
  } as unknown as D1Database;
}

describe("getAllSetsWithFallback", () => {
  it("returns the snapshot alone when there's no D1 binding at all (local dev)", async () => {
    expect(await getAllSetsWithFallback(undefined)).toEqual(staticSnapshot);
  });

  it("merges a live D1 result with the snapshot when D1 is reachable", async () => {
    const uploaded = {
      id: "set-999-new",
      title: "Form:at 999",
      artist: "New Artist",
      date: "2026-09-01",
      venue: null,
      description: null,
      duration: null,
      src: "https://cdn.formatglasgow.com/sets/set-999-new/audio.mp3",
      artwork: null,
      peaks: null,
      size_bytes: null,
      created_at: 9999999999999,
    };
    const db = createFakeD1([{ match: /FROM sets/, all: [uploaded] }]);

    const result = await getAllSetsWithFallback(db);

    expect(result[0]).toMatchObject({ id: "set-999-new", artist: "New Artist" });
    expect(result).toHaveLength(staticSnapshot.length + 1);
  });

  it("falls back to the snapshot alone when the live D1 query throws (a real outage)", async () => {
    const db = createFakeD1([{ match: /FROM sets/, throws: true }]);

    expect(await getAllSetsWithFallback(db)).toEqual(staticSnapshot);
  });

  it("excludes a set that's tombstoned in admin_deleted_sets, even though the snapshot still has it", async () => {
    const staticSet = staticSnapshot[0];
    if (!staticSet) throw new Error("snapshot is empty — test fixture assumption broken");
    const db = createFakeD1([
      { match: /FROM sets ORDER BY/, all: [] }, // deleted: nothing left in D1's live sets table
      { match: /admin_deleted_sets/, all: [{ set_id: staticSet.id }] },
    ]);

    const result = await getAllSetsWithFallback(db);

    expect(result.some((s) => s.id === staticSet.id)).toBe(false);
  });

  it("degrades to today's behaviour (stale entry may still show) if the tombstone read fails — never blanks the catalogue", async () => {
    const staticSet = staticSnapshot[0];
    if (!staticSet) throw new Error("snapshot is empty — test fixture assumption broken");
    const db = createFakeD1([
      { match: /FROM sets ORDER BY/, all: [] },
      { match: /admin_deleted_sets/, throws: true },
    ]);

    const result = await getAllSetsWithFallback(db);

    expect(result.some((s) => s.id === staticSet.id)).toBe(true);
  });
});

// `getAllSetsLive` exists specifically because
// `getAllSetsWithFallback` above resolves (never rejects) on both "no D1
// binding" and "the live query threw" — indistinguishable from a genuine
// merged result to a caller that just does `.then()`. `CatalogueSync.tsx`
// needs that distinction to decide `catalogueConfirmed` correctly (see
// catalogueSlice.ts) — every case that resolves successfully above must
// instead REJECT here.
describe("getAllSetsLive", () => {
  it("rejects when there's no D1 binding at all (local dev) — does NOT resolve with the snapshot", async () => {
    await expect(getAllSetsLive(undefined)).rejects.toThrow();
  });

  it("rejects when the live D1 query throws — does NOT resolve with the snapshot", async () => {
    const db = createFakeD1([{ match: /FROM sets/, throws: true }]);
    await expect(getAllSetsLive(db)).rejects.toThrow();
  });

  it("resolves with the merged result when D1 is genuinely reachable", async () => {
    const uploaded = {
      id: "set-999-new",
      title: "Form:at 999",
      artist: "New Artist",
      date: "2026-09-01",
      venue: null,
      description: null,
      duration: null,
      src: "https://cdn.formatglasgow.com/sets/set-999-new/audio.mp3",
      artwork: null,
      peaks: null,
      size_bytes: null,
      created_at: 9999999999999,
    };
    const db = createFakeD1([{ match: /FROM sets/, all: [uploaded] }]);

    const result = await getAllSetsLive(db);

    expect(result[0]).toMatchObject({ id: "set-999-new", artist: "New Artist" });
    expect(result).toHaveLength(staticSnapshot.length + 1);
  });

  it("excludes a tombstoned set from the live-fetch result too — CatalogueSync's own copy must agree with the SSR page", async () => {
    const staticSet = staticSnapshot[0];
    if (!staticSet) throw new Error("snapshot is empty — test fixture assumption broken");
    const db = createFakeD1([
      { match: /FROM sets ORDER BY/, all: [] },
      { match: /admin_deleted_sets/, all: [{ set_id: staticSet.id }] },
    ]);

    const result = await getAllSetsLive(db);

    expect(result.some((s) => s.id === staticSet.id)).toBe(false);
  });
});

describe("getSetByIdWithFallback", () => {
  it("returns the snapshot's entry without touching D1, when present there", async () => {
    const staticSet = staticSnapshot[0];
    if (!staticSet) throw new Error("snapshot is empty — test fixture assumption broken");
    const db = createFakeD1([{ match: /./, throws: true }]);

    expect(await getSetByIdWithFallback(db, staticSet.id)).toEqual(staticSet);
  });

  it("returns null (not the snapshot) when D1 throws and the id isn't in the snapshot", async () => {
    const db = createFakeD1([{ match: /WHERE id = \?/, throws: true }]);

    expect(await getSetByIdWithFallback(db, "set-999-uploaded-only")).toBeNull();
  });

  it("returns null when there's no D1 binding and the id isn't in the snapshot", async () => {
    expect(await getSetByIdWithFallback(undefined, "set-999-uploaded-only")).toBeNull();
  });

  // The case that matters most: without this, the detail page for a deleted
  // set didn't just render stale data, it kept PLAYING — deletion never
  // touches R2. `null` here is what makes the route's existing
  // `if (!set) throw notFound()` fire instead.
  it("returns null (not the stale, still-playable snapshot) for a set that's genuinely deleted and tombstoned", async () => {
    const staticSet = staticSnapshot[0];
    if (!staticSet) throw new Error("snapshot is empty — test fixture assumption broken");
    const db = createFakeD1([
      { match: /WHERE id = \?/, first: null },
      { match: /admin_deleted_sets/, all: [{ set_id: staticSet.id }] },
    ]);

    expect(await getSetByIdWithFallback(db, staticSet.id)).toBeNull();
  });
});

// `isKnownSetId` is the anti-spam existence check used by
// `routes/api/event.ts`/`.../signal.ts`, now a thin wrapper around
// `resolveKnownSet` (see ~/data/sets.ts). Deliberately the OPPOSITE
// precedence from `getSetByIdWithFallback` above (snapshot-first, the
// `sets` table only on a miss or for a deleted id) — see that function's comment for why
// that's correct here even though the read path is D1-first. The tombstone
// check (`fetchDeletedSetIds`) always runs when a D1 binding exists, though,
// snapshot hit or miss — that's the fix for a deleted set's snapshot copy
// still reading as "known" until the next deploy regenerates it.
describe("isKnownSetId", () => {
  it("resolves a snapshot id as true even when the tombstone check errors (fails open, not closed, on that read)", async () => {
    const staticSet = staticSnapshot[0];
    if (!staticSet) throw new Error("snapshot is empty — test fixture assumption broken");
    const db = createFakeD1([{ match: /./, throws: true }]);

    expect(await isKnownSetId(db, staticSet.id)).toBe(true);
  });

  it("rejects a snapshot id that's been tombstoned (deleted, not since restored)", async () => {
    const staticSet = staticSnapshot[0];
    if (!staticSet) throw new Error("snapshot is empty — test fixture assumption broken");
    const db = createFakeD1([
      { match: /admin_deleted_sets/, all: [{ set_id: staticSet.id }] },
      { match: /FROM sets WHERE id = \?/, first: null },
    ]);

    expect(await isKnownSetId(db, staticSet.id)).toBe(false);
  });

  it("falls back to D1 on a snapshot miss and resolves true on a D1 hit", async () => {
    const db = createFakeD1([{ match: /FROM sets WHERE id = \?/, first: { 1: 1 } }]);

    expect(await isKnownSetId(db, "uploaded-since-last-deploy")).toBe(true);
  });

  it("resolves false on a snapshot miss + D1 miss", async () => {
    const db = createFakeD1([{ match: /FROM sets WHERE id = \?/, first: null }]);

    expect(await isKnownSetId(db, "not-a-real-set")).toBe(false);
  });

  it("throws on a snapshot miss when the read of sets fails: unknown isn't the same as not there", async () => {
    const db = createFakeD1([{ match: /./, throws: true }]);

    await expect(isKnownSetId(db, "not-a-real-set")).rejects.toThrow();
  });

  it("resolves false when there's no D1 binding and the id isn't in the snapshot", async () => {
    expect(await isKnownSetId(undefined, "not-a-real-set")).toBe(false);
  });

  it("skips the sets-existence query on a snapshot hit, even though it still pays the tombstone check", async () => {
    const staticSet = staticSnapshot[0];
    if (!staticSet) throw new Error("snapshot is empty — test fixture assumption broken");
    // No route for `SELECT duration FROM sets WHERE id = ?` at all — if
    // resolveKnownSet ever reached that query on a snapshot hit, this fake
    // would throw "No fake D1 route matched SQL" and fail the test.
    const db = createFakeD1([{ match: /admin_deleted_sets/, all: [] }]);

    expect(await isKnownSetId(db, staticSet.id)).toBe(true);
  });
});
