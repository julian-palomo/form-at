// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { SAMPLE_OVERALL_STATS } from "~/data/sample-stats";
import { answerFigures } from "~/routes/api/figures";
import { seedListens } from "../../../../../packages/data/tests/helpers/listensFixture";
import { createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

const ask = (query: string, db: D1Database | undefined, hasCloudflareEnv = true) =>
  answerFigures(new Request(`https://formatglasgow.com/api/figures${query}`), {
    db,
    hasCloudflareEnv,
  });
const seeded = () => {
  const db = createTestD1();
  seedListens(db);
  return db;
};

// Stands in for Cloudflare's cache, which drops a response after its max-age.
function stubCache() {
  const stored = new Map<string, { response: Response; until: number }>();
  const cache = {
    match: async (key: Request) => {
      const hit = stored.get(key.url);
      return hit && Date.now() < hit.until ? hit.response.clone() : undefined;
    },
    put: async (key: Request, response: Response) => {
      const seconds = Number(
        /max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1],
      );
      stored.set(key.url, { response, until: Date.now() + seconds * 1000 });
    },
  };
  vi.stubGlobal("caches", { default: cache });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("gives the site's totals, and a set's figures", async () => {
  const db = seeded();
  const totals = await ask("", db);
  expect(totals.status).toBe(200);
  expect(totals.headers.get("cache-control")).toBe("no-store");
  expect(await totals.json()).toMatchObject({ totalSeconds: 1415, isSampleData: false });
  expect(await (await ask("?set=set-002-til", db)).json()).toMatchObject({ totalSeconds: 1105 });
});

it("gives null for a set with no figures, and refuses an id that can't be one", async () => {
  const none = await ask("?set=set-009-nobody", seeded());
  expect(none.status).toBe(200);
  expect(await none.json()).toBeNull();
  expect((await ask("?set=../x", seeded())).status).toBe(400);
});

it("says a read failed, never that there are no figures", async () => {
  const db = seeded();
  db.raw.exec("DROP TABLE plays");
  expect((await ask("", db)).status).toBe(503);
  expect((await ask("", undefined)).status).toBe(503);
});

it("gives the sample totals outside Cloudflare", async () => {
  expect(await (await ask("", undefined, false)).json()).toEqual(SAMPLE_OVERALL_STATS);
  expect(await (await ask("?set=set-002-til", undefined, false)).json()).toBeNull();
});

it("reads the database once for everyone asking within 10 seconds", async () => {
  vi.useFakeTimers();
  stubCache();
  const db = seeded();
  const prepare = vi.spyOn(db, "prepare");
  await ask("", db);
  const reads = prepare.mock.calls.length;
  expect(reads).toBeGreaterThan(0);
  const second = await ask("?ignored=1", db);
  expect(prepare).toHaveBeenCalledTimes(reads);
  expect(second.headers.get("cache-control")).toBe("no-store");
  await ask("?set=set-002-til", db);
  expect(prepare.mock.calls.length).toBeGreaterThan(reads);
  const before = prepare.mock.calls.length;
  vi.advanceTimersByTime(10_000);
  await ask("", db);
  expect(prepare).toHaveBeenCalledTimes(before + reads);
});

it("never shares a failure", async () => {
  stubCache();
  const broken = seeded();
  broken.raw.exec("DROP TABLE plays");
  expect((await ask("", broken)).status).toBe(503);
  expect((await ask("", seeded())).status).toBe(200);
});
