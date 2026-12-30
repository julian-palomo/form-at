import { expect, it } from "vitest";
import { listensComparison } from "~/listens";
import { type TestD1, createTestD1 } from "../helpers/sqliteD1";

const MINUTE = 60_000;
const NOW = Date.UTC(2026, 11, 24, 12);
const FROM = Date.UTC(2026, 11, 20);
const DAY_22 = Date.UTC(2026, 11, 22, 10);
const DAY_23 = Date.UTC(2026, 11, 23, 10);

type Segment = { id: string | null; set?: string; at: number; seconds: number };
type Row = { id: string; set?: string; at: number; seconds: number; received?: number };

const SEGMENTS: Segment[] = [
  { id: "equal", at: DAY_22, seconds: 200 },
  { id: "equal", at: DAY_22 + 4 * MINUTE, seconds: 100 },
  { id: "different", at: DAY_22, seconds: 300 },
  { id: "only-plays", at: DAY_22, seconds: 60 },
  { id: "only-plays", at: DAY_22 + 2 * MINUTE, seconds: 40 },
  { id: "short", at: DAY_22, seconds: 10 },
  { id: null, at: DAY_22, seconds: 500 },
  { id: "before", at: FROM - 24 * 60 * MINUTE, seconds: 400 },
  // The phone's start is before the days asked for; its segment arrived after.
  { id: "edge-out", at: FROM + MINUTE, seconds: 70 },
  // Started at 23:59 on the 21st; its segment arrived on the 22nd.
  { id: "edge-day", at: Date.UTC(2026, 11, 22, 0, 1), seconds: 100 },
  { id: "going-pair", at: NOW - 30 * MINUTE, seconds: 120 },
  { id: "going-old", at: NOW - 3 * MINUTE, seconds: 120 },
  { id: "two-sets", at: DAY_23, seconds: 50 },
  { id: "two-sets", set: "set-b", at: DAY_23 + MINUTE, seconds: 50 },
];

const ROWS: Row[] = [
  { id: "equal", at: DAY_22 - 5 * MINUTE, seconds: 300 },
  { id: "different", at: DAY_22 - 5 * MINUTE, seconds: 240 },
  { id: "only-listens", at: DAY_22, seconds: 50 },
  { id: "short", at: DAY_22, seconds: 12 },
  { id: "before", at: FROM - 24 * 60 * MINUTE, seconds: 400 },
  { id: "edge-out", at: FROM - MINUTE, seconds: 70 },
  { id: "edge-day", at: Date.UTC(2026, 11, 21, 23, 59), seconds: 100 },
  { id: "going-pair", at: NOW - 32 * MINUTE, seconds: 300, received: NOW - 3 * MINUTE },
  { id: "two-sets", at: DAY_23, seconds: 100 },
];

function seeded(): TestD1 {
  const db = createTestD1();
  const segment = db.raw.prepare(
    `INSERT INTO plays (set_id, set_title, set_artist, country, started_at, listened_seconds, session_id)
     VALUES (?, 'Title', 'Artist', 'GB', ?, ?, ?)`,
  );
  for (const { id, set = "set-a", at, seconds } of SEGMENTS) segment.run(set, at, seconds, id);
  const row = db.raw.prepare(
    `INSERT INTO listens (id, set_id, set_title, set_artist, country, started_at, last_listened_at,
       listened_seconds, seq, is_saved, app_version, received_at)
     VALUES (?, ?, 'Title', 'Artist', 'GB', ?, ?, ?, 3, 0, 'abc1234', ?)`,
  );
  for (const { id, set = "set-a", at, seconds, received = at + seconds * 1000 } of ROWS) {
    row.run(id, set, at, at + seconds * 1000, seconds, received);
  }
  return db;
}

const run = (statement: keyof ReturnType<typeof listensComparison>) =>
  seeded().raw.prepare(listensComparison(FROM, NOW)[statement]).all();

it("counts each day's listens and seconds both ways, on the day the listen started", () => {
  expect(run("byDay")).toEqual([
    { day: "2026-12-21", old_listens: 1, old_seconds: 100, new_listens: 1, new_seconds: 100 },
    { day: "2026-12-22", old_listens: 3, old_seconds: 710, new_listens: 3, new_seconds: 602 },
    { day: "2026-12-23", old_listens: 2, old_seconds: 100, new_listens: 1, new_seconds: 100 },
  ]);
});

it("says how many listens are in both and in one only, and how many of each count", () => {
  expect(run("pairs")).toEqual([
    { side: "both", n: 5, old_counted: 4, new_counted: 4 },
    { side: "only in listens", n: 1, old_counted: 0, new_counted: 1 },
    { side: "only in plays", n: 2, old_counted: 2, new_counted: 0 },
  ]);
});

it("puts the listens in both in bands by how far their seconds are apart", () => {
  expect(run("apart")).toEqual([
    { band: "-59 to -6", n: 1, seconds: -50 },
    { band: "-5 to 5", n: 3, seconds: -2 },
    { band: "60 or more", n: 1, seconds: 60 },
  ]);
});

it("lists the pairs furthest apart first, and none that agree", () => {
  expect(run("furthest")).toEqual([
    {
      id: "different",
      set_id: "set-a",
      old_seconds: 300,
      new_seconds: 240,
      seq: 3,
      app_version: "abc1234",
    },
    {
      id: "two-sets",
      set_id: "set-a",
      old_seconds: 50,
      new_seconds: 100,
      seq: 3,
      app_version: "abc1234",
    },
    {
      id: "short",
      set_id: "set-a",
      old_seconds: 10,
      new_seconds: 12,
      seq: 3,
      app_version: "abc1234",
    },
  ]);
});

it("lists the listens found on one side only, with that side's set", () => {
  expect(run("onlyOne")).toEqual([
    { side: "only in listens", id: "only-listens", set_id: "set-a", started: DAY_22, seconds: 50 },
    { side: "only in plays", id: "only-plays", set_id: "set-a", started: DAY_22, seconds: 100 },
    {
      side: "only in plays",
      id: "two-sets",
      set_id: "set-b",
      started: DAY_23 + MINUTE,
      seconds: 50,
    },
  ]);
});

it("counts the ids whose segments are under more than one set", () => {
  expect(run("idsOverSets")).toEqual([{ ids_over_sets: 1, rows_with_another_set: 1 }]);
});

it("counts apart the listens whose last activity is within 10 minutes of the run", () => {
  expect(run("stillGoing")).toEqual([{ n: 2 }]);
});

it("refuses a time that isn't a whole number, since it is written into the statement", () => {
  expect(() => listensComparison(1.5, NOW)).toThrow();
  expect(() => listensComparison(FROM, Number.NaN)).toThrow();
});
