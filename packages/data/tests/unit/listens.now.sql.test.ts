import { expect, it } from "vitest";
import { countListensSince, readLastSegmentAt } from "~/listens";
import { createTestD1 } from "../helpers/sqliteD1";

const dbWith = (...segments: [session: string | null, at: number][]) => {
  const db = createTestD1();
  const insert = db.raw.prepare(
    "INSERT INTO plays (set_id, set_title, set_artist, started_at, listened_seconds, session_id) VALUES ('a', 't', 'a', ?, 60, ?)",
  );
  for (const [session, at] of segments) insert.run(at, session);
  return db;
};

it("counts the listens stored from a moment on, however many segments each has", async () => {
  const db = dbWith(["one", 999], ["one", 1000], ["one", 2000], ["two", 999], [null, 1500]);
  expect(await countListensSince(db, 1000)).toBe(2);
});

it("gives the last segment's time, and null when there is none", async () => {
  expect(await readLastSegmentAt(dbWith(["one", 5000], ["two", 3000]))).toBe(5000);
  expect(await readLastSegmentAt(createTestD1())).toBeNull();
});
