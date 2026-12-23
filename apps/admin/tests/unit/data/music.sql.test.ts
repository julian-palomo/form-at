// @vitest-environment node
import { countListensStartedByHour, readListenEnds } from "@form-at/data/listens";
import { beforeEach, describe, expect, it } from "vitest";
import { readSavedShare, readTapPlaces } from "~/data/music";
import { overviewPeriod } from "~/utils/period";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// The two reads whose answer rests on the SQL itself, against real SQLite
// built from apps/web/schema.sql.

const NOW = new Date("2026-12-16T12:00:00Z");
const period = overviewPeriod(NOW);
const IN_PERIOD = period.midMs + 3_600_000;

let db: TestD1;

type Segment = {
  set?: string;
  session: string | null;
  at?: number;
  saved?: 0 | 1 | null;
  end?: number | null;
};

function play({ set = "a", session, at = IN_PERIOD, saved = 0, end = null }: Segment) {
  db.raw
    .prepare(
      "INSERT INTO plays (set_id, set_title, set_artist, started_at, listened_seconds, is_offline, session_id, end_position) VALUES (?, 't', 'a', ?, 60, ?, ?, ?)",
    )
    .run(set, at, saved, session, end);
}

beforeEach(() => {
  db = createTestD1();
});

describe("readSavedShare on SQLite", () => {
  it("counts a listen once, as from a saved set if any of its segments was", async () => {
    play({ session: "s1", saved: 0 });
    play({ session: "s1", saved: 1 });
    play({ session: "s1", saved: null });
    play({ session: "s2", saved: 0 });
    play({ session: "s2", saved: 0 });
    expect(await readSavedShare(db, period)).toEqual({ fromSaved: 1, notFromSaved: 1, unknown: 0 });
  });

  it("counts a listen as unknown only when no segment says", async () => {
    play({ session: "s1", saved: null });
    play({ session: "s1", saved: null });
    expect(await readSavedShare(db, period)).toEqual({ fromSaved: 0, notFromSaved: 0, unknown: 1 });
  });

  it("counts each row without a session as its own listen", async () => {
    play({ session: null, saved: 1 });
    play({ session: null, saved: 1 });
    expect((await readSavedShare(db, period)).fromSaved).toBe(2);
  });

  it("leaves out listens outside the last four weeks", async () => {
    play({ session: "old", saved: 1, at: period.midMs - 1 });
    play({ session: "new", saved: 1, at: period.endMs });
    expect(await readSavedShare(db, period)).toEqual({ fromSaved: 0, notFromSaved: 0, unknown: 0 });
  });
});

describe("readListenEnds on SQLite", () => {
  it("takes where a listen's latest segment ended", async () => {
    play({ session: "s1", at: 1000, end: 120 });
    play({ session: "s1", at: 2000, end: 900 });
    expect(await readListenEnds(db, 5000)).toEqual([{ setId: "a", end: 900 }]);
  });

  it("takes the later-inserted of two segments stored at the same instant", async () => {
    play({ session: "s1", at: 1000, end: 120 });
    play({ session: "s1", at: 1000, end: 300 });
    expect(await readListenEnds(db, 5000)).toEqual([{ setId: "a", end: 300 }]);
  });

  it("leaves a listen out when its latest segment's end is unknown", async () => {
    play({ session: "s1", at: 1000, end: 120 });
    play({ session: "s1", at: 2000, end: null });
    expect(await readListenEnds(db, 5000)).toEqual([]);
  });

  it("takes each row without a session as its own listen", async () => {
    play({ session: null, at: 1000, end: 50 });
    play({ session: null, at: 2000, end: 70 });
    const ends = await readListenEnds(db, 5000);
    expect(ends.map((row) => row.end).sort()).toEqual([50, 70]);
  });

  it("leaves out listens stored at or after the given instant", async () => {
    play({ session: "s1", at: 5000, end: 120 });
    expect(await readListenEnds(db, 5000)).toEqual([]);
  });
});

describe("countListensStartedByHour on SQLite", () => {
  const HOUR = 3_600_000;
  const first = period.startMs + 10 * HOUR;

  it("counts a listen once, in the hour of its earliest segment", async () => {
    play({ session: "s1", at: first + 2 * HOUR });
    play({ session: "s1", at: first });
    play({ session: "s1", at: first + 5 * HOUR });
    expect(await countListensStartedByHour(db, period.startMs, period.endMs)).toEqual([
      { hour: first / HOUR, n: 1 },
    ]);
  });

  it("leaves out a listen that started before the period", async () => {
    play({ session: "early", at: period.startMs - HOUR });
    play({ session: "early", at: period.startMs + HOUR });
    expect(await countListensStartedByHour(db, period.startMs, period.endMs)).toEqual([]);
  });

  it("counts each row with no session as its own listen", async () => {
    play({ session: null, at: first });
    play({ session: null, at: first + 3 * HOUR });
    expect(await countListensStartedByHour(db, period.startMs, period.endMs)).toEqual([
      { hour: first / HOUR, n: 1 },
      { hour: first / HOUR + 3, n: 1 },
    ]);
  });

  it("takes a listen just before the period's end and not one at it", async () => {
    play({ session: "in", at: period.endMs - 1 });
    play({ session: "out", at: period.endMs });
    expect(await countListensStartedByHour(db, period.startMs, period.endMs)).toEqual([
      { hour: period.endMs / HOUR - 1, n: 1 },
    ]);
  });
});

describe("readTapPlaces on SQLite", () => {
  const FROM = period.midMs;
  const TO = NOW.getTime();

  function tap(type: string, place: string | null, at = IN_PERIOD) {
    db.raw
      .prepare(
        "INSERT INTO events (event_type, set_id, is_standalone, created_at, place) VALUES (?, 'a', 0, ?, ?)",
      )
      .run(type, at, place);
  }

  it("counts shares and saves by the place they were tapped", async () => {
    tap("share_click", "card");
    tap("share_click", "card");
    tap("share_click", "player");
    tap("save_click", "set-page");
    expect(await readTapPlaces(db, FROM, TO)).toEqual({
      shares: { card: 2, "set-page": 0, player: 1 },
      saves: { card: 0, "set-page": 1, player: 0 },
    });
  });

  it("leaves out a tap with no place, another event type and a place it doesn't know", async () => {
    tap("share_click", null);
    tap("save_click", null);
    tap("story_create_tap", "card");
    tap("share_click", "somewhere");
    tap("save_click", "card");
    expect(await readTapPlaces(db, FROM, TO)).toEqual({
      shares: { card: 0, "set-page": 0, player: 0 },
      saves: { card: 1, "set-page": 0, player: 0 },
    });
  });

  it("counts from the first instant asked for up to, and not including, the last", async () => {
    tap("share_click", "card", FROM - 1);
    tap("share_click", "set-page", FROM);
    tap("share_click", "player", TO - 1);
    tap("share_click", "card", TO);
    expect((await readTapPlaces(db, FROM, TO)).shares).toEqual({
      card: 0,
      "set-page": 1,
      player: 1,
    });
  });
});
