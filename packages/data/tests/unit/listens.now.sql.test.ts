import { expect, it } from "vitest";
import { countListensSince, readLastSegmentAt } from "~/listens";
import { createTestD1 } from "../helpers/sqliteD1";

const dbWith = (...segments: [session: string | null, at: number, seconds?: number][]) => {
  const db = createTestD1();
  const insert = db.raw.prepare(
    "INSERT INTO plays (set_id, set_title, set_artist, started_at, listened_seconds, session_id) VALUES ('a', 't', 'a', ?, ?, ?)",
  );
  for (const [session, at, seconds = 60] of segments) insert.run(at, seconds, session);
  return db;
};

it("counts the listens stored from a moment on, however many segments each has", async () => {
  const db = dbWith(["one", 999], ["one", 1000], ["one", 2000], ["two", 999], [null, 1500]);
  expect(await countListensSince(db, 1000)).toBe(2);
});

it("leaves out a listen that hasn't reached 20 seconds, and adds up its earlier segments", async () => {
  const db = dbWith(["tap", 2000, 19], ["resumed", 900, 15], ["resumed", 2000, 5]);
  expect(await countListensSince(db, 1000)).toBe(1);
});

it("gives the last segment's time, and null when there is none", async () => {
  expect(await readLastSegmentAt(dbWith(["one", 5000], ["two", 3000]))).toBe(5000);
  expect(await readLastSegmentAt(createTestD1())).toBeNull();
});
