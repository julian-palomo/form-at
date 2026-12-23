// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { readDeviceCount, readPushPage, readPushResults } from "~/data/push-opens";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// Push opens and listens per push, against real SQLite built from
// apps/web/schema.sql.

const HOUR = 3_600_000;
const at = (iso: string) => Date.parse(iso);
const NOW = new Date("2026-12-30T00:00:00Z");

let db: TestD1;

function send(sentAt: number, title: string, url: string | null, sentCount = 40) {
  db.raw
    .prepare(
      "INSERT INTO admin_push_sends (sent_at, sent_by_email, title, body, url, recipient_count, sent_count, failed_count, dead_removed_count) VALUES (?, 'a@example.com', ?, 'b', ?, ?, ?, 1, 2)",
    )
    .run(sentAt, title, url, sentCount, sentCount);
}

// Stored as the endpoint stores it: rounded down to the hour.
function arrival(atMs: number, ref: string | null = "push") {
  db.raw
    .prepare(
      "INSERT INTO visit_sources (ref, referrer_host, landing, created_at) VALUES (?, NULL, 'home', ?)",
    )
    .run(ref, Math.floor(atMs / HOUR) * HOUR);
}

function play(session: string, atMs: number) {
  db.raw
    .prepare(
      "INSERT INTO plays (set_id, set_title, set_artist, started_at, listened_seconds, session_id) VALUES ('a', 't', 'a', ?, 60, ?)",
    )
    .run(atMs, session);
}

beforeEach(() => {
  db = createTestD1();
});

describe("readPushResults on SQLite", () => {
  it("counts the push opens of a push inside its 48 whole hours", async () => {
    const sent = at("2026-12-20T10:20:00Z");
    send(sent, "one", "/?ref=push");
    arrival(at("2026-12-20T10:40:00Z"));
    arrival(at("2026-12-22T09:59:00Z"));
    arrival(at("2026-12-22T10:05:00Z"));
    arrival(at("2026-12-20T11:00:00Z"), "ig-bio");
    arrival(at("2026-12-20T11:00:00Z"), null);
    const [result] = await readPushResults(db, NOW);
    expect(result).toMatchObject({
      title: "one",
      measure: "yes",
      pushOpens: 2,
      open: false,
      sentCount: 40,
      failedCount: 1,
      deadRemovedCount: 2,
      sentByEmail: "a@example.com",
    });
  });

  it("gives an arrival in the next push's hour to the next push only", async () => {
    send(at("2026-12-20T10:00:00Z"), "A", "/?ref=push");
    send(at("2026-12-20T14:20:00Z"), "B", "/?ref=push");
    arrival(at("2026-12-20T12:30:00Z"));
    arrival(at("2026-12-20T14:40:00Z"));
    const results = await readPushResults(db, NOW);
    expect(results.map((r) => [r.title, r.pushOpens])).toEqual([
      ["B", 1],
      ["A", 1],
    ]);
  });

  it("gives a push the opens that follow a later push whose link stores none", async () => {
    send(at("2026-12-20T10:00:00Z"), "A", "/?ref=push");
    send(at("2026-12-20T14:20:00Z"), "B", "https://ra.co/events/1");
    arrival(at("2026-12-20T15:40:00Z"));
    const results = await readPushResults(db, NOW);
    expect(results.map((r) => [r.title, r.measure, r.pushOpens])).toEqual([
      ["B", "outside-link", null],
      ["A", "yes", 1],
    ]);
  });

  it("counts listens started after the push and in the same time before it", async () => {
    const sent = at("2026-12-20T10:20:00Z");
    send(sent, "one", "/?ref=push");
    play("before-1", sent - HOUR);
    play("before-out", sent - 49 * HOUR);
    play("after-1", sent + HOUR);
    play("after-1", sent + 2 * HOUR);
    play("after-2", sent + 47 * HOUR);
    play("after-out", sent + 49 * HOUR);
    const [result] = await readPushResults(db, NOW);
    expect(result).toMatchObject({ listensAfter: 2, listensBefore: 1, hours: 48 });
  });

  it("counts a listen already going when the push went out as before it only", async () => {
    const sent = at("2026-12-20T10:20:00Z");
    send(sent, "one", "/?ref=push");
    play("going", sent - 60_000);
    play("going", sent + 60_000);
    const [result] = await readPushResults(db, NOW);
    expect(result).toMatchObject({ listensAfter: 0, listensBefore: 1 });
  });

  it("says why a push cannot be measured, counts no push opens for it, and still counts listens", async () => {
    const sent = at("2026-12-10T10:00:00Z");
    send(sent, "old", null);
    arrival(sent + HOUR);
    play("after", sent + HOUR);
    const [result] = await readPushResults(db, NOW);
    expect(result).toMatchObject({ measure: "no-link", pushOpens: null, listensAfter: 1 });
  });

  it("marks the earlier of two pushes sent within the same hour", async () => {
    send(at("2026-12-20T10:05:00Z"), "A", "/?ref=push");
    send(at("2026-12-20T10:40:00Z"), "B", "/?ref=push");
    arrival(at("2026-12-20T10:50:00Z"));
    const results = await readPushResults(db, NOW);
    expect(results.map((r) => [r.title, r.measure, r.pushOpens])).toEqual([
      ["B", "yes", 1],
      ["A", "same-hour", null],
    ]);
  });

  it("is open while the 48 hours run", async () => {
    send(NOW.getTime() - 6 * HOUR, "fresh", "/?ref=push");
    const [result] = await readPushResults(db, NOW);
    expect(result).toMatchObject({ open: true, hours: 6, pushOpens: 0 });
  });

  it("returns no rows when nothing was sent", async () => {
    expect(await readPushResults(db, NOW)).toEqual([]);
  });
});

describe("readDeviceCount", () => {
  function device(endpoint: string) {
    db.raw
      .prepare(
        "INSERT INTO push_subscriptions (endpoint, p256dh, auth, is_standalone, created_at) VALUES (?, 'k', 'a', 1, 0)",
      )
      .run(endpoint);
  }

  it("counts the devices with notifications on", async () => {
    device("https://push.example/1");
    device("https://push.example/2");
    expect(await readDeviceCount(db)).toBe(2);
  });

  it("is 0 for an empty table, a real zero", async () => {
    expect(await readDeviceCount(db)).toBe(0);
  });

  it("throws when the count answers no row: that is a failed read, not 0", async () => {
    const noRow = {
      prepare: () => ({ first: async () => null }),
    } as unknown as D1Database;
    await expect(readDeviceCount(noRow)).rejects.toThrow();
  });
});

describe("readPushPage", () => {
  it("keeps the results and gives a null count when the count can't be read", async () => {
    const failing = new Proxy(db, {
      get(target, key, receiver) {
        if (key !== "prepare") return Reflect.get(target, key, receiver);
        return (sql: string) => {
          if (sql.includes("FROM push_subscriptions")) throw new Error("D1 down");
          return target.prepare(sql);
        };
      },
    });
    const page = await readPushPage(failing, NOW);
    expect(page.subscriberCount).toBeNull();
    expect(page.results).toEqual([]);
    expect(page.isSampleData).toBe(false);
  });
});
