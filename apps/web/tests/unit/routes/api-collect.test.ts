// @vitest-environment node
import { sets as snapshot } from "@form-at/data/sets";
import { beforeEach, describe, expect, it } from "vitest";
import { answerCollect } from "~/routes/api/collect";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// The whole endpoint against real SQLite, built from schema.sql.

const set = snapshot[0];
if (!set) throw new Error("snapshot is empty");

const NOW = Date.UTC(2026, 11, 24, 12);
const DAY = "2026-12-24";
const DAY_MS = 24 * 60 * 60 * 1000;

let db: TestD1;
beforeEach(() => {
  db = createTestD1();
});

const report = (change: Record<string, unknown> = {}) => ({
  kind: "listen",
  id: "listen-1",
  happenedAt: NOW - 60_000,
  lastListenedAt: NOW,
  setId: set.id,
  setTitle: set.title,
  setArtist: set.artist,
  listenedSeconds: 60,
  endPosition: 60,
  isSaved: false,
  seq: 1,
  ...change,
});
const action = (id: string, body: unknown = { event_type: "app_launch", is_standalone: true }) => ({
  kind: "action",
  id,
  happenedAt: NOW - 5000,
  action: body,
});
const arrival = (
  id: string,
  body: unknown = { ref: null, referrerHost: null, landing: "home" },
) => ({
  kind: "arrival",
  id,
  happenedAt: NOW - 5000,
  arrival: body,
});

type Answer = {
  stored: { id: string; seq: number | null }[];
  refused: string[];
  failed: string[];
  refusedWithoutId: number;
};

async function send(
  messages: unknown[],
  options: { on?: D1Database | undefined; request?: Record<string, unknown> } = {},
): Promise<{ status: number; answer: Answer }> {
  const body = JSON.stringify({ sentAt: NOW, appVersion: "build-1", messages, ...options.request });
  const response = await answerCollect(
    new Request("https://formatglasgow.com/api/collect", { method: "POST", body }),
    "on" in options ? options.on : db,
    NOW,
  );
  const text = await response.text();
  return { status: response.status, answer: (text ? JSON.parse(text) : null) as Answer };
}

/** The database, except that a statement whose SQL matches throws, `times` times. */
function failingOn(pattern: RegExp, times = Number.POSITIVE_INFINITY): D1Database {
  let left = times;
  return {
    ...db,
    prepare: (sql: string) => {
      if (pattern.test(sql) && left > 0) {
        left -= 1;
        throw new Error("simulated D1 failure");
      }
      return db.prepare(sql);
    },
  } as unknown as D1Database;
}

const all = (sql: string) => db.raw.prepare(sql).all() as Record<string, unknown>[];
const problems = () =>
  all("SELECT kind, reason, count FROM intake_problems ORDER BY kind, reason").map(
    (row) => `${row.kind}/${row.reason}: ${row.count}`,
  );

describe("POST /api/collect, a listen", () => {
  it("stores a report and names it with its seq", async () => {
    const { status, answer } = await send([report()]);
    expect(status).toBe(200);
    expect(answer).toEqual({
      stored: [{ id: "listen-1", seq: 1 }],
      refused: [],
      failed: [],
      refusedWithoutId: 0,
    });
    expect(all("SELECT * FROM listens")).toEqual([
      {
        id: "listen-1",
        set_id: set.id,
        set_title: set.title,
        set_artist: set.artist,
        country: "unknown",
        started_at: NOW - 60_000,
        last_listened_at: NOW,
        listened_seconds: 60,
        end_position: 60,
        seq: 1,
        is_saved: 0,
        app_version: "build-1",
        received_at: NOW,
      },
    ]);
    expect(all("SELECT * FROM intake_days")).toEqual([
      { day: DAY, new_listens: 1, new_unknown_listens: 0 },
    ]);
  });

  it("stores the country the request came from", async () => {
    const request = new Request("https://formatglasgow.com/api/collect", {
      method: "POST",
      body: JSON.stringify({ sentAt: NOW, messages: [report()] }),
    });
    Object.defineProperty(request, "cf", { value: { country: "GB" } });
    await answerCollect(request, db, NOW);
    expect(all("SELECT country FROM listens")).toEqual([{ country: "GB" }]);
  });

  it("dates a listen right when the phone's clock is two days wrong", async () => {
    const phoneNow = NOW - 2 * DAY_MS;
    await send([report({ happenedAt: phoneNow - 90_000, lastListenedAt: phoneNow - 30_000 })], {
      request: { sentAt: phoneNow },
    });
    expect(all("SELECT started_at, last_listened_at FROM listens")).toEqual([
      { started_at: NOW - 90_000, last_listened_at: NOW - 30_000 },
    ]);
  });

  it("counts a listen as new once, however many reports it sends", async () => {
    await send([report({ seq: 1 }), report({ seq: 2, listenedSeconds: 90 })]);
    await send([report({ seq: 3, listenedSeconds: 120 })]);
    expect(all("SELECT listened_seconds, seq FROM listens")).toEqual([
      { listened_seconds: 120, seq: 3 },
    ]);
    expect(all("SELECT new_listens FROM intake_days")).toEqual([{ new_listens: 1 }]);
  });

  it("stores a listen of a set it doesn't know, and counts it apart", async () => {
    const { answer } = await send([report({ setId: "set-not-uploaded-yet" })]);
    expect(answer.stored).toEqual([{ id: "listen-1", seq: 1 }]);
    expect(all("SELECT set_id FROM listens")).toEqual([{ set_id: "set-not-uploaded-yet" }]);
    expect(all("SELECT * FROM intake_days")).toEqual([
      { day: DAY, new_listens: 1, new_unknown_listens: 1 },
    ]);
  });

  it("knows a set that is only in the database, or only in the deletion log", async () => {
    db.raw
      .prepare(
        "INSERT INTO sets (id, title, artist, date, src, created_at) VALUES ('set-live', 't', 'a', '2026-12-05', 'x', 2)",
      )
      .run();
    db.raw
      .prepare(
        "INSERT INTO admin_deleted_sets (deleted_at, deleted_by_email, play_count_at_deletion, set_id, title, artist, date, src, created_at) VALUES (1, 'a@example.com', 0, 'set-gone', 't', 'a', '2026-12-05', 'x', 0)",
      )
      .run();
    await send([
      report({ id: "a-1", setId: "set-live" }),
      report({ id: "a-2", setId: "set-gone" }),
    ]);
    expect(all("SELECT * FROM intake_days")).toEqual([
      { day: DAY, new_listens: 2, new_unknown_listens: 0 },
    ]);
  });

  it("holds back the 1,001st new listen of unknown sets of a day, and stores the rest", async () => {
    db.raw
      .prepare(
        "INSERT INTO intake_days (day, new_listens, new_unknown_listens) VALUES (?, 1500, 999)",
      )
      .run(DAY);
    const { status, answer } = await send([
      report({ id: "u-1", setId: "set-x" }),
      report({ id: "u-2", setId: "set-x" }),
      report({ id: "k-1" }),
    ]);
    expect(status).toBe(200);
    expect(answer.stored.map((s) => s.id)).toEqual(["u-1", "k-1"]);
    expect(answer.failed).toEqual(["u-2"]);
    expect(answer.refused).toEqual([]);
    expect(problems()).toEqual(["listen/over_daily_limit: 1"]);
    expect(all("SELECT * FROM intake_days")).toEqual([
      { day: DAY, new_listens: 1502, new_unknown_listens: 1000 },
    ]);
  });

  it("holds back the 20,001st new listen of a day, and still takes reports of stored ones", async () => {
    await send([report({ id: "old-1" })]);
    db.raw.prepare("UPDATE intake_days SET new_listens = 20000 WHERE day = ?").run(DAY);
    const { status, answer } = await send([
      report({ id: "new-1" }),
      report({ id: "old-1", seq: 2, listenedSeconds: 90 }),
    ]);
    expect(status).toBe(200);
    expect(answer.failed).toEqual(["new-1"]);
    expect(answer.stored).toEqual([{ id: "old-1", seq: 2 }]);
    expect(problems()).toEqual(["listen/over_daily_limit: 1"]);
  });

  it("answers 503 when the only message is held back", async () => {
    db.raw.prepare("INSERT INTO intake_days (day, new_listens) VALUES (?, 20000)").run(DAY);
    expect((await send([report()])).status).toBe(503);
  });
});

describe("POST /api/collect, actions and arrivals", () => {
  it("stores each once, however many times it is sent", async () => {
    await send([action("act-1"), arrival("arr-1")]);
    const { answer } = await send([action("act-1"), arrival("arr-1")]);
    expect(answer.stored).toEqual([
      { id: "act-1", seq: null },
      { id: "arr-1", seq: null },
    ]);
    expect(all("SELECT event_type, created_at, message_id FROM events")).toEqual([
      { event_type: "app_launch", created_at: NOW - 5000, message_id: "act-1" },
    ]);
    expect(all("SELECT landing, created_at, message_id FROM visit_sources")).toEqual([
      {
        landing: "home",
        created_at: Math.floor((NOW - 5000) / 3_600_000) * 3_600_000,
        message_id: "arr-1",
      },
    ]);
  });

  it("refuses what the app's rules don't keep, and counts it", async () => {
    const { answer } = await send([
      action("act-1", { event_type: "made_up", is_standalone: true }),
      action("act-2", {
        event_type: "share_click",
        is_standalone: true,
        set_id: "set-nobody-knows",
      }),
      arrival("arr-1", { ref: null, referrerHost: "formatglasgow.com", landing: "home" }),
    ]);
    expect(answer.refused).toEqual(["act-1", "act-2", "arr-1"]);
    expect(answer.stored).toEqual([]);
    expect(problems()).toEqual(["action/not_kept: 2", "arrival/not_kept: 1"]);
  });

  it("keeps an action of a set outside the snapshot as failed while sets can't be read, and stores it on the next try", async () => {
    db.raw
      .prepare(
        "INSERT INTO sets (id, title, artist, date, src, created_at) VALUES ('set-live', 't', 'a', '2026-12-05', 'x', 2)",
      )
      .run();
    const share = action("act-1", {
      event_type: "share_click",
      is_standalone: true,
      set_id: "set-live",
    });
    const down = await send([share], { on: failingOn(/FROM sets/) });
    expect(down.status).toBe(503);
    expect(down.answer.failed).toEqual(["act-1"]);
    expect(down.answer.refused).toEqual([]);
    const up = await send([share]);
    expect(up.answer.stored).toEqual([{ id: "act-1", seq: null }]);
    expect(all("SELECT set_id FROM events")).toEqual([{ set_id: "set-live" }]);
  });
});

describe("POST /api/collect, what goes wrong", () => {
  it("stores the good messages of a request and counts the bad ones", async () => {
    const { status, answer } = await send([
      report({ id: "good-1" }),
      report({ id: "bad-1", listenedSeconds: "sixty" }),
      { kind: "listen" },
      "nonsense",
      report({ id: "long-1", setTitle: "t".repeat(201) }),
      action("act-1"),
    ]);
    expect(status).toBe(200);
    expect(answer).toEqual({
      stored: [
        { id: "good-1", seq: 1 },
        { id: "act-1", seq: null },
      ],
      refused: ["bad-1", "long-1"],
      failed: [],
      refusedWithoutId: 2,
    });
    expect(problems()).toEqual([
      "listen/malformed: 2",
      "listen/too_long: 1",
      "request/malformed: 1",
    ]);
  });

  it("answers 503 with no database", async () => {
    expect((await send([report()], { on: undefined })).status).toBe(503);
  });

  it("keeps every listen as failed when it can't read which are new, and stores the rest", async () => {
    const { status, answer } = await send([report(), action("act-1")], {
      on: failingOn(/FROM listens/),
    });
    expect(status).toBe(200);
    expect(answer.failed).toEqual(["listen-1"]);
    expect(answer.stored).toEqual([{ id: "act-1", seq: null }]);
    expect(problems()).toEqual(["listen/failed: 1"]);
  });

  it("answers 503 when the database fails, and stores the listen once on the next try", async () => {
    const broken = failingOn(/INTO listens/, 1);
    const first = await send([report()], { on: broken });
    expect(first.status).toBe(503);
    expect(first.answer.failed).toEqual(["listen-1"]);
    const second = await send([report()], { on: broken, request: { failedTries: 1 } });
    expect(second.status).toBe(200);
    expect(second.answer.stored).toEqual([{ id: "listen-1", seq: 1 }]);
    expect(all("SELECT id FROM listens")).toEqual([{ id: "listen-1" }]);
    expect(problems()).toEqual(["listen/failed: 1", "request/failed_tries: 1"]);
  });

  it("goes on with the other messages when one statement throws", async () => {
    const { status, answer } = await send([report(), action("act-1")], {
      on: failingOn(/INTO events/),
    });
    expect(status).toBe(200);
    expect(answer.stored).toEqual([{ id: "listen-1", seq: 1 }]);
    expect(answer.failed).toEqual(["act-1"]);
    expect(problems()).toEqual(["action/failed: 1"]);
  });

  it("answers 503 to a body that didn't arrive whole", async () => {
    const request = new Request("https://formatglasgow.com/api/collect", { method: "POST" });
    request.text = () => Promise.reject(new Error("connection lost"));
    expect((await answerCollect(request, db, NOW)).status).toBe(503);
    expect(problems()).toEqual([]);
  });

  it("answers 400 to what isn't a request, to over 50 messages and to over 32 KB, and counts it", async () => {
    const post = (body: string) =>
      answerCollect(
        new Request("https://formatglasgow.com/api/collect", { method: "POST", body }),
        db,
        NOW,
      );
    expect((await post("not json")).status).toBe(400);
    expect((await post(JSON.stringify({ messages: [] }))).status).toBe(400);
    expect((await send(Array(51).fill(report()))).status).toBe(400);
    expect(
      (await post(JSON.stringify({ sentAt: NOW, messages: [], pad: "x".repeat(33_000) }))).status,
    ).toBe(400);
    expect(problems()).toEqual(["request/malformed: 3", "request/too_long: 1"]);
    expect(all("SELECT * FROM listens")).toEqual([]);
  });

  it("answers 200 to a request with nothing in it", async () => {
    expect((await send([])).status).toBe(200);
  });
});
