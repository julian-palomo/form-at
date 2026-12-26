// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { type Live, keepLastRead, readLive } from "~/data/live";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

const MINUTE = 60_000;
const DAY = 86_400_000;
// A Wednesday at noon: the day has 12 hours and the week two and a half days.
const NOW = new Date("2026-12-23T12:00:00Z");
const now = NOW.getTime();
const TODAY = Date.UTC(2026, 11, 23);
const MONDAY = Date.UTC(2026, 11, 21);

let db: TestD1;
beforeEach(() => {
  db = createTestD1();
});

const listen = (session: string, at: number, seconds = 60, set = "not-in-the-catalogue") =>
  db.raw
    .prepare(
      "INSERT INTO plays (set_id, set_title, set_artist, started_at, listened_seconds, session_id) VALUES (?, 'Stored title', 'Someone', ?, ?, ?)",
    )
    .run(set, at, seconds, session);
const arrive = (at: number) =>
  db.raw.prepare("INSERT INTO visit_sources (landing, created_at) VALUES ('home', ?)").run(at);
const record = (type: string, at: number) =>
  db.raw
    .prepare("INSERT INTO events (event_type, is_standalone, created_at) VALUES (?, 1, ?)")
    .run(type, at);

describe("readLive", () => {
  it("counts today and this week, a listen once, and last week in neither", async () => {
    listen("today", TODAY, 600);
    listen("today", TODAY + MINUTE, 600);
    listen("yesterday", TODAY - 1, 300);
    listen("monday", MONDAY, 60);
    listen("last week", MONDAY - 1, 9999);
    expect((await readLive(db, NOW)).listening).toEqual({
      listens: { today: 1, week: 3 },
      seconds: { today: 1200, week: 1560 },
    });
  });

  it("counts arrivals and opens of the app the same way", async () => {
    for (const at of [TODAY, TODAY - 1, MONDAY, MONDAY - 1]) {
      arrive(at);
      record("app_launch", at);
      record("save_click", at);
    }
    const live = await readLive(db, NOW);
    expect(live.arrivals).toEqual({ today: 1, week: 3 });
    expect(live.appOpens).toEqual({ today: 1, week: 3 });
  });

  it("has a listen going on up to three minutes after its last segment, not after", async () => {
    listen("just in", now - 3 * MINUTE);
    listen("just out", now - 3 * MINUTE - 1);
    expect((await readLive(db, NOW)).now).toEqual({
      goingOn: 1,
      lastStoredAt: now - 3 * MINUTE,
    });
  });

  it("names a set from the catalogue, or as it was stored, most listened first", async () => {
    listen("a", TODAY, 60, "set-002-til");
    listen("b", TODAY, 120);
    listen("c", TODAY - DAY, 999);
    expect((await readLive(db, NOW)).setsToday).toEqual([
      { setId: "not-in-the-catalogue", name: "Someone · Stored title", seconds: 120 },
      { setId: "set-002-til", name: "t.i.l. · Form:at 002", seconds: 60 },
    ]);
  });

  it("is zeros and an empty list with nothing stored, and never null", async () => {
    const none = { today: 0, week: 0 };
    expect(await readLive(db, NOW)).toEqual({
      readAt: now,
      now: { goingOn: 0, lastStoredAt: null },
      listening: { listens: none, seconds: none },
      arrivals: none,
      appOpens: none,
      setsToday: [],
      intakeProblems: 0,
    });
  });

  it("adds up the times storing went wrong in the last seven days, without what the rules leave out", async () => {
    const problem = (day: string, reason: string, count: number) =>
      db.raw
        .prepare(
          "INSERT INTO intake_problems (day, kind, reason, count) VALUES (?, 'listen', ?, ?)",
        )
        .run(day, reason, count);
    problem("2026-12-23", "malformed", 2);
    problem("2026-12-17", "failed_tries", 3);
    problem("2026-12-16", "malformed", 50);
    problem("2026-12-23", "not_kept", 70);
    expect((await readLive(db, NOW)).intakeProblems).toBe(5);
  });

  it("gives null, never 0, when the problems can't be read", async () => {
    db.raw.exec("DROP TABLE intake_problems");
    expect((await readLive(db, NOW)).intakeProblems).toBeNull();
  });

  it("gives null for a source that fails, and the others as they are", async () => {
    listen("today", TODAY);
    db.raw.exec("DROP TABLE visit_sources");
    const live = await readLive(db, NOW);
    expect(live.arrivals).toBeNull();
    expect(live.listening?.listens.today).toBe(1);
    expect(live.appOpens).toEqual({ today: 0, week: 0 });
  });

  it("never scans the events table", async () => {
    const asked: string[] = [];
    const prepare = db.prepare.bind(db);
    db.prepare = (sql: string) => {
      asked.push(sql);
      return prepare(sql);
    };
    await readLive(db, NOW);
    const steps = asked
      .flatMap((sql) => db.raw.prepare(`EXPLAIN QUERY PLAN ${sql}`).all())
      .map((row) => String(row.detail));
    expect(steps.some((step) => step.startsWith("SEARCH events"))).toBe(true);
    expect(steps.filter((step) => step.startsWith("SCAN events"))).toEqual([]);
  });
});

describe("keepLastRead", () => {
  const live = (over: Partial<Live> = {}): Live => ({
    readAt: 1,
    now: { goingOn: 1, lastStoredAt: 1 },
    listening: { listens: { today: 1, week: 1 }, seconds: { today: 1, week: 1 } },
    arrivals: { today: 1, week: 1 },
    appOpens: { today: 1, week: 1 },
    setsToday: [],
    intakeProblems: 0,
    ...over,
  });

  it("keeps what a source last said when it can't be read, and says so", () => {
    const next = live({ readAt: 2, arrivals: null, appOpens: { today: 5, week: 5 } });
    expect(keepLastRead(live(), next)).toEqual({
      data: live({ readAt: 2, appOpens: { today: 5, week: 5 } }),
      isComplete: false,
    });
  });

  it("is complete once everything was read, zeros included", () => {
    const zeros = live({ arrivals: { today: 0, week: 0 } });
    expect(keepLastRead(live(), zeros)).toEqual({ data: zeros, isComplete: true });
  });

  it("keeps the last count of problems when it can't be read", () => {
    const kept = keepLastRead(live({ intakeProblems: 4 }), live({ intakeProblems: null }));
    expect(kept.data.intakeProblems).toBe(4);
    expect(kept.isComplete).toBe(false);
  });

  it("has nothing to keep for a source never read", () => {
    expect(keepLastRead(null, live({ arrivals: null })).data.arrivals).toBeNull();
  });
});
