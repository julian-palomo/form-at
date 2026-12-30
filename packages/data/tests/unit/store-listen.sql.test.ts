import { expect, it } from "vitest";
import { type StoredListen, readStoredListenIds, storeListen } from "~/listens";
import { createTestD1 } from "../helpers/sqliteD1";

// The reports of one listen: its total grows, and `seq` with it.
const reportAt = (seq: number): StoredListen => ({
  id: "listen-1",
  setId: "set-a",
  setTitle: "Form:at 004",
  setArtist: "hubey",
  country: "GB",
  startedAt: 1_000,
  lastListenedAt: 1_000 + seq * 30_000,
  listenedSeconds: seq * 30,
  endPosition: 100 + seq * 30,
  seq,
  isSaved: seq >= 3,
  appVersion: seq >= 3 ? "build-2" : "build-1",
  receivedAt: 5_000 + seq,
});

const row = (db: ReturnType<typeof createTestD1>) =>
  db.raw.prepare("SELECT * FROM listens").all() as Record<string, unknown>[];

const LAST = {
  id: "listen-1",
  set_id: "set-a",
  set_title: "Form:at 004",
  set_artist: "hubey",
  country: "GB",
  started_at: 1_000,
  last_listened_at: 151_000,
  listened_seconds: 150,
  end_position: 250,
  seq: 5,
  is_saved: 1,
  app_version: "build-2",
};

// Every order of five reports is 120; these are the ones that differ in what
// arrives first, what arrives last and what repeats.
const ORDERS = [
  [1, 2, 3, 4, 5],
  [5, 4, 3, 2, 1],
  [3, 5, 1, 4, 2],
  [5, 1, 5, 2, 2, 4, 3, 3, 1, 4],
  [2, 5, 5],
  [5],
  [4, 5, 1],
];

it.each(ORDERS.map((order) => [order]))(
  "ends with the last report's state when they arrive as %j",
  async (order) => {
    const db = createTestD1();
    for (const seq of order) await storeListen(db, reportAt(seq));
    const rows = row(db);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject(LAST);
  },
);

it("says when the latest report arrived, whichever it was", async () => {
  const db = createTestD1();
  await storeListen(db, reportAt(5));
  await storeListen(db, { ...reportAt(2), receivedAt: 9_999 });
  expect(row(db)[0]).toMatchObject({ ...LAST, received_at: 9_999 });
});

it("keeps the larger total even when it comes with a smaller seq", async () => {
  const db = createTestD1();
  await storeListen(db, { ...reportAt(2), listenedSeconds: 500 });
  await storeListen(db, reportAt(3));
  expect(row(db)[0]).toMatchObject({ listened_seconds: 500, seq: 3, end_position: 190 });
});

it("never moves a listen to another set, start or country", async () => {
  const db = createTestD1();
  await storeListen(db, reportAt(1));
  await storeListen(db, {
    ...reportAt(2),
    setId: "set-b",
    setTitle: "Other",
    setArtist: "Someone",
    country: "ES",
    startedAt: 77,
  });
  expect(row(db)[0]).toMatchObject({
    set_id: "set-a",
    set_title: "Form:at 004",
    set_artist: "hubey",
    country: "GB",
    started_at: 1_000,
    listened_seconds: 60,
  });
});

it("stores a position of null, and keeps two listens apart", async () => {
  const db = createTestD1();
  await storeListen(db, { ...reportAt(1), endPosition: null });
  await storeListen(db, { ...reportAt(1), id: "listen-2" });
  expect(row(db).map((r) => [r.id, r.end_position])).toEqual([
    ["listen-1", null],
    ["listen-2", 130],
  ]);
});

it("tells which of some ids are stored", async () => {
  const db = createTestD1();
  await storeListen(db, reportAt(1));
  expect(await readStoredListenIds(db, ["listen-1", "listen-9"])).toEqual(new Set(["listen-1"]));
  expect(await readStoredListenIds(db, [])).toEqual(new Set());
});
