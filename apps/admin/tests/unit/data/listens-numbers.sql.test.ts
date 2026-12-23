// @vitest-environment node
import { countListensStartedByHour, readListenEnds } from "@form-at/data/listens";
import { beforeEach, expect, it } from "vitest";
import { fetchListeningStats, fetchPlayStats } from "~/data/admin-stats";
import { readCountries, readSavedShare, readSetRows } from "~/data/music";
import { readDailyListening, readTopSets } from "~/data/overview";
import { readPushResults } from "~/data/push-opens";
import { fetchSetsWithPlayCounts } from "~/data/sets-admin";
import { deleteSetWithAudit } from "~/routes/api/sets";
import type { Period } from "~/utils/period";
import {
  noonDaysAgo,
  seedListens,
} from "../../../../../packages/data/tests/helpers/listensFixture";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// The number every admin read of listens gives for one set of rows, on real
// SQLite: a change to how listens are read shows here as a changed number.

const DAY_MS = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// Eight weeks ending yesterday, whatever weekday that is.
const endMs = noonDaysAgo(0) - DAY_MS / 2;
const startMs = endMs - 56 * DAY_MS;
const period: Period = {
  startMs,
  midMs: endMs - 28 * DAY_MS,
  endMs,
  startDay: isoDay(startMs),
  midDay: isoDay(endMs - 28 * DAY_MS),
  endDay: isoDay(endMs - DAY_MS),
  days: Array.from({ length: 56 }, (_, i) => isoDay(startMs + i * DAY_MS)),
};
/** Where a day so many days ago falls in the period. */
const dayIndex = (daysAgo: number) => 56 - daysAgo;

let db: TestD1;
beforeEach(() => {
  db = createTestD1();
  seedListens(db);
  db.raw
    .prepare(
      "INSERT INTO sets (id, title, artist, date, src, duration, created_at) VALUES ('set-002-til', 'T', 'A', '2026-01-01', 's', '10:00', 1)",
    )
    .run();
});

it("Overview", async () => {
  const listening = await readDailyListening(db, period);
  expect(listening.listensBefore).toBe(3);
  expect(listening.listensLast).toBe(2);
  expect(listening.countedSecondsLast).toBe(450);
  const heard = listening.dailySeconds.flatMap((seconds, day) => (seconds ? [[day, seconds]] : []));
  expect(heard).toEqual([
    [dayIndex(50), 70],
    [dayIndex(30), 285],
    [dayIndex(25), 300],
    [dayIndex(20), 60],
    [dayIndex(19), 90],
  ]);
  expect((await readTopSets(db, period)).map(({ setId, seconds }) => [setId, seconds])).toEqual([
    ["not-in-the-catalogue", 300],
    ["set-002-til", 150],
  ]);
});

it("Music", async () => {
  expect(await readSavedShare(db, period)).toEqual({ fromSaved: 1, notFromSaved: 1, unknown: 0 });
  expect(await readSetRows(db, period)).toMatchObject([
    { setId: "set-002-til", seconds: 150, listens: 1, reach: 0.25 },
  ]);
  expect(await readCountries(db, period)).toEqual([
    { label: "Spain", seconds: 150 },
    { label: "Unknown", seconds: 300 },
  ]);
  expect(await readListenEnds(db, Date.now() + DAY_MS)).toEqual(
    // The listen of 10 seconds doesn't count, so its end isn't here.
    [{ setId: "set-002-til", end: 285 }],
  );
  const hour = (ms: number) => Math.floor(ms / 3_600_000);
  expect(await countListensStartedByHour(db, period.startMs, period.endMs)).toEqual([
    { hour: hour(noonDaysAgo(50)), n: 2 },
    { hour: hour(noonDaysAgo(30)), n: 1 },
    { hour: hour(noonDaysAgo(25)), n: 1 },
    { hour: hour(noonDaysAgo(20)) + 11, n: 1 },
  ]);
});

it("People's earlier charts", async () => {
  expect(await fetchPlayStats(db)).toMatchObject({
    total: 6,
    offlineCount: 2,
    onlineCount: 2,
    excludedCount: 2,
    weeklyTrend: [0, 2, 0, 0, 2, 1, 0, 0, 0],
    topSets: [
      { setId: "set-002-til", playCount: 5 },
      { setId: "not-in-the-catalogue", playCount: 1 },
    ],
  });
  expect(await fetchListeningStats(db)).toMatchObject({
    totalMinutes: 24,
    plays: 6,
    avgMinutesPerPlay: 3.9,
    weeklyMinutes: [0, 1, 0, 0, 10, 3, 0, 0, 0],
    perSet: [
      { setId: "set-002-til", minutes: 18, plays: 5, avgMinutesPerPlay: 3.7 },
      { setId: "not-in-the-catalogue", minutes: 5, plays: 1, avgMinutesPerPlay: 5 },
    ],
  });
});

it("Push: a listen belongs to its first segment", async () => {
  db.raw
    .prepare(
      `INSERT INTO admin_push_sends (sent_at, sent_by_email, title, body, recipient_count, sent_count, failed_count, dead_removed_count)
       VALUES (?, 'a@example.com', 't', 'b', 1, 1, 0, 0)`,
    )
    .run(noonDaysAgo(30) + 60_000);
  const [result] = await readPushResults(db, new Date());
  expect(result).toMatchObject({ listensBefore: 1, listensAfter: 0 });
});

it("the sets list, and the count a deletion keeps", async () => {
  expect(await fetchSetsWithPlayCounts(db)).toMatchObject([{ id: "set-002-til", playCount: 5 }]);
  await deleteSetWithAudit(db, "set-002-til", "a@example.com");
  expect(
    db.raw.prepare("SELECT play_count_at_deletion AS n FROM admin_deleted_sets").get(),
  ).toEqual({ n: 5 });
});
