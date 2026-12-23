import { describe, expect, it } from "vitest";
import {
  LISTENS_REPORT,
  countListensEachSide,
  countListensStarted,
  countSetListens,
  readDailyListens,
  readDailySeconds,
  readListenEnds,
  readListenTotals,
  readListeningBySet,
  readListeningBySetBetween,
  readMostPlayedSets,
  readSetDailyListens,
  readSetTotals,
  readTopCountries,
} from "~/listens";
import { noonDaysAgo, seedListens } from "../helpers/listensFixture";
import { createTestD1 } from "../helpers/sqliteD1";

it("the report's statements run, and count listens like every other read", () => {
  const db = createTestD1();
  seedListens(db);
  const rows = (sql: string) => db.raw.prepare(sql).all();

  expect(rows(LISTENS_REPORT.perSet)).toMatchObject([
    { set_id: "set-002-til", plays: 5, total_seconds: 1105, avg_seconds: 221 },
    { set_id: "not-in-the-catalogue", plays: 1, total_seconds: 310, avg_seconds: 300 },
  ]);
  expect(rows(LISTENS_REPORT.totals)).toMatchObject([
    { plays: 6, unique_sets: 2, countries: 4, total_seconds: 1415, avg_seconds: 234 },
  ]);
  expect(rows(LISTENS_REPORT.countries)).toContainEqual({
    country: "ES",
    plays: 1,
    total_seconds: 150,
  });
  expect(rows(LISTENS_REPORT.matrix)).toHaveLength(5);
  expect(rows(LISTENS_REPORT.daily)).toHaveLength(7);
});

describe("a listen counts from 20 seconds", () => {
  type Row = { session: string | null; seconds: number; at?: number; country?: string };
  const dbWith = (...rows: Row[]) => {
    const db = createTestD1();
    const insert = db.raw.prepare(
      "INSERT INTO plays (set_id, set_title, set_artist, country, started_at, listened_seconds, session_id) VALUES ('a', 't', 'a', ?, ?, ?, ?)",
    );
    for (const { session, seconds, at = 1000, country = "GB" } of rows)
      insert.run(country, at, seconds, session);
    return db;
  };

  it("not at 19, yes at 20", async () => {
    expect(await countSetListens(dbWith({ session: "s", seconds: 19 }), "a")).toBe(0);
    expect(await countSetListens(dbWith({ session: "s", seconds: 20 }), "a")).toBe(1);
  });

  it("adds up a listen's segments, and judges a row with no session on its own", async () => {
    const half = { seconds: 10 };
    expect(
      await countSetListens(dbWith({ session: "s", ...half }, { session: "s", ...half }), "a"),
    ).toBe(1);
    expect(
      await countSetListens(dbWith({ session: null, ...half }, { session: null, ...half }), "a"),
    ).toBe(0);
  });

  it("keeps every second listened, and leaves the short listens out of the average", async () => {
    const db = dbWith({ session: "long", seconds: 100 }, { session: "short", seconds: 19 });
    const figures = { listens: 1, seconds: 119, countedSeconds: 100 };
    expect(await readListenTotals(db)).toMatchObject(figures);
    expect(await readSetTotals(db, "a")).toMatchObject(figures);
    expect(await readListeningBySet(db)).toEqual([{ setId: "a", ...figures }]);
    expect(await readListeningBySetBetween(db, 0, 2000)).toEqual([{ setId: "a", ...figures }]);
  });

  it("judges a listen whole, also when part of it is outside the bounds", async () => {
    const db = dbWith(
      { session: "s", seconds: 15, at: 1000 },
      { session: "s", seconds: 15, at: 9000 },
    );
    expect(await countListensStarted(db, 0, 5000)).toBe(1);
    expect(await countListensStarted(db, 5000, 10_000)).toBe(0);
    expect(await countListensEachSide(db, 0, 5000, 10_000)).toEqual({
      before: { listens: 1, seconds: 30 },
      after: { listens: 0, seconds: 0 },
    });
    expect(await readListeningBySetBetween(db, 5000, 10_000)).toEqual([
      { setId: "a", listens: 0, seconds: 15, countedSeconds: 0 },
    ]);
  });

  it("counts one across midnight once, on the day it started", async () => {
    const midnight = noonDaysAgo(3) + 43_200_000;
    const db = dbWith(
      { session: "s", seconds: 60, at: midnight - 1000 },
      { session: "s", seconds: 60, at: midnight + 1000 },
    );
    const day = new Date(midnight - 1000).toISOString().slice(0, 10);
    expect(await readDailyListens(db, 60)).toEqual([{ day, count: 1 }]);
    expect(await readSetDailyListens(db, "a", 60)).toEqual([{ day, count: 1 }]);
    expect(await readDailySeconds(db, 60)).toHaveLength(2);
  });

  it("gives a listen the country it started in", async () => {
    const db = dbWith(
      { session: "s", seconds: 60, at: 2000, country: "ES" },
      { session: "s", seconds: 60, at: 1000, country: "GB" },
    );
    expect(await readTopCountries(db, "a")).toEqual(["gb"]);
    expect(await readSetTotals(db, "a")).toMatchObject({ countries: 1 });
  });

  it("shows no date, country or end of a listen that doesn't count", async () => {
    const db = dbWith({ session: "s", seconds: 19 });
    db.raw.prepare("UPDATE plays SET end_position = 19").run();
    expect(await readSetTotals(db, "a")).toEqual({
      listens: 0,
      seconds: 19,
      countedSeconds: 0,
      countries: 0,
      firstPlay: null,
      lastPlay: null,
    });
    expect(await readTopCountries(db, "a")).toEqual([]);
    expect(await readListenEnds(db, 5000)).toEqual([]);
    expect(await readMostPlayedSets(db, 5)).toEqual([]);
  });
});
