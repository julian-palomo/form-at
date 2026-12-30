// @vitest-environment node
import "fake-indexeddb/auto";
import type { ListenReport } from "@form-at/data/intake";
import { sets as snapshot } from "@form-at/data/sets";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetOutboxForTests, putReport, readOutbox, sendOutbox, syncOutbox } from "~/data/outbox";
import { answerCollect } from "~/routes/api/collect";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// The phone's outbox against the real endpoint on real SQLite: `fetch` is
// routed to `answerCollect`.

const set = snapshot[0];
if (!set) throw new Error("snapshot is empty");

let db: TestD1;
let server: D1Database | undefined;
let requests: { messages: { id: string }[]; failedTries: number }[];
let answerWith: ((request: Request) => Promise<Response>) | null;

const report = (id: string, seq = 1, listenedSeconds = 30): ListenReport => ({
  kind: "listen",
  id,
  happenedAt: Date.now() - 60_000,
  lastListenedAt: Date.now(),
  setId: set.id,
  setTitle: set.title,
  setArtist: set.artist,
  listenedSeconds,
  endPosition: listenedSeconds,
  isSaved: false,
  seq,
});

function failingOnce(pattern: RegExp): D1Database {
  let left = 1;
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

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  forgetOutboxForTests();
  db = createTestD1();
  server = db;
  requests = [];
  answerWith = null;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("/api/collect");
    expect(init.keepalive).toBe(true);
    requests.push(JSON.parse(String(init.body)));
    const request = new Request("https://formatglasgow.com/api/collect", {
      method: "POST",
      body: String(init.body),
    });
    return answerWith ? answerWith(request) : answerCollect(request, server, Date.now());
  });
});
afterEach(() => vi.unstubAllGlobals());

const stored = () =>
  db.raw.prepare("SELECT id, listened_seconds, seq FROM listens ORDER BY id").all();
const kept = async () => (await readOutbox()).map((entry) => `${entry.id}#${entry.report.seq}`);

describe("the outbox", () => {
  it("keeps one entry per listen, the newest report", async () => {
    await putReport(report("listen-1", 1, 10));
    await putReport(report("listen-1", 2, 20));
    await putReport(report("listen-2"));
    expect(await kept()).toEqual(["listen-1#2", "listen-2#1"]);
  });

  it("sends what it keeps and forgets what the server stored", async () => {
    await putReport(report("listen-1", 2, 40));
    await sendOutbox();
    expect(stored()).toEqual([{ id: "listen-1", listened_seconds: 40, seq: 2 }]);
    expect(await kept()).toEqual([]);
    await sendOutbox();
    expect(requests).toHaveLength(1);
  });

  it("stores a listen once when the database fails on the first try and works on the second", async () => {
    server = failingOnce(/INTO listens/);
    await putReport(report("listen-1"));
    await sendOutbox();
    expect(stored()).toEqual([]);
    expect(await kept()).toEqual(["listen-1#1"]);
    await sendOutbox();
    expect(stored()).toEqual([{ id: "listen-1", listened_seconds: 30, seq: 1 }]);
    expect(await kept()).toEqual([]);
    await sendOutbox();
    expect(stored()).toHaveLength(1);
  });

  it("keeps everything when there is no connection, and says how many tries failed", async () => {
    answerWith = () => Promise.reject(new TypeError("Failed to fetch"));
    await putReport(report("listen-1"));
    await sendOutbox();
    await sendOutbox();
    expect(await kept()).toEqual(["listen-1#1"]);
    answerWith = null;
    await sendOutbox();
    expect(requests.map((r) => r.failedTries)).toEqual([0, 1, 2]);
    expect(await kept()).toEqual([]);
    await putReport(report("listen-2"));
    await sendOutbox();
    expect(requests[3]?.failedTries).toBe(0);
  });

  it("keeps everything when the server has no database or answers rubbish", async () => {
    server = undefined;
    await putReport(report("listen-1"));
    await sendOutbox();
    expect(await kept()).toEqual(["listen-1#1"]);
    answerWith = async () => new Response("<html>gateway error</html>", { status: 200 });
    await sendOutbox();
    expect(await kept()).toEqual(["listen-1#1"]);
  });

  it("keeps a newer report written while the older one was being sent", async () => {
    await putReport(report("listen-1", 1, 10));
    answerWith = async (request) => {
      await putReport(report("listen-1", 2, 20));
      return answerCollect(request, db, Date.now());
    };
    await sendOutbox();
    answerWith = null;
    // The newer one went out in the same call's next round, or is still kept.
    await sendOutbox();
    expect(stored()).toEqual([{ id: "listen-1", listened_seconds: 20, seq: 2 }]);
    expect(await kept()).toEqual([]);
  });

  it("does not delete an entry when the server names it with another seq", async () => {
    await putReport(report("listen-1", 5, 50));
    answerWith = async () =>
      new Response(
        JSON.stringify({
          stored: [{ id: "listen-1", seq: 4 }],
          refused: [],
          failed: [],
          refusedWithoutId: 0,
        }),
        { status: 200 },
      );
    await sendOutbox();
    expect(await kept()).toEqual(["listen-1#5"]);
  });

  it("forgets what the server refuses for good, and keeps the rest", async () => {
    await putReport({ ...report("listen-bad"), setTitle: "t".repeat(201) });
    await putReport(report("listen-good"));
    await sendOutbox();
    expect(await kept()).toEqual([]);
    expect(stored()).toEqual([{ id: "listen-good", listened_seconds: 30, seq: 1 }]);
  });

  it("empties 60 entries in three requests of at most 25", async () => {
    for (let i = 0; i < 60; i += 1) await putReport(report(`listen-${String(i).padStart(2, "0")}`));
    await sendOutbox();
    expect(requests.map((r) => r.messages.length)).toEqual([25, 25, 10]);
    expect(stored()).toHaveLength(60);
    expect(await kept()).toEqual([]);
  });

  it("sends the entries of a refused request one by one, and drops the one refused alone", async () => {
    await putReport(report("listen-1"));
    await putReport(report("listen-2"));
    answerWith = async (request) => {
      const body = (await request.clone().json()) as { messages: { id: string }[] };
      const hasBad = body.messages.some((message) => message.id === "listen-1");
      return hasBad ? new Response(null, { status: 400 }) : answerCollect(request, db, Date.now());
    };
    await sendOutbox();
    expect(requests.map((r) => r.messages.map((m) => m.id))).toEqual([
      ["listen-1", "listen-2"],
      ["listen-1"],
      ["listen-2"],
    ]);
    expect(await kept()).toEqual([]);
    expect(stored()).toEqual([{ id: "listen-2", listened_seconds: 30, seq: 1 }]);
  });

  it("keeps every entry when each is refused alone too: the request is what is wrong", async () => {
    await putReport(report("listen-1"));
    await putReport(report("listen-2"));
    answerWith = async () => new Response(null, { status: 400 });
    await sendOutbox();
    expect(await kept()).toEqual(["listen-1#1", "listen-2#1"]);
  });

  it("drops nothing refused alone when no other entry got an answer", async () => {
    await putReport(report("listen-1"));
    await putReport(report("listen-2"));
    answerWith = async (request) => {
      const body = (await request.clone().json()) as { messages: { id: string }[] };
      if (body.messages.length === 1 && body.messages[0]?.id === "listen-2") {
        throw new TypeError("Failed to fetch");
      }
      return new Response(null, { status: 400 });
    };
    await sendOutbox();
    expect(await kept()).toEqual(["listen-1#1", "listen-2#1"]);
  });

  it("fails the service worker's sync while something is left, so the browser tries again", async () => {
    await putReport(report("listen-1"));
    answerWith = () => Promise.reject(new TypeError("Failed to fetch"));
    await expect(syncOutbox()).rejects.toThrow();
    answerWith = null;
    await expect(syncOutbox()).resolves.toBeUndefined();
    expect(stored()).toHaveLength(1);
  });

  it("drops an entry it has kept for over 30 days", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-01T00:00:00Z"));
    await putReport(report("listen-old"));
    vi.setSystemTime(new Date("2026-12-24T00:00:00Z"));
    await putReport(report("listen-new"));
    await sendOutbox();
    vi.useRealTimers();
    expect(requests[0]?.messages.map((m) => m.id)).toEqual(["listen-new"]);
    expect(await kept()).toEqual([]);
  });

  it("runs one send at a time: a second call waits for the first and sends what is left", async () => {
    await putReport(report("listen-1"));
    const first = sendOutbox();
    const second = sendOutbox();
    await Promise.all([first, second]);
    expect(requests).toHaveLength(1);
    expect(stored()).toHaveLength(1);
  });

  it("never throws when there is no IndexedDB", async () => {
    // @ts-expect-error a browser that gives the page no storage
    globalThis.indexedDB = undefined;
    forgetOutboxForTests();
    await expect(putReport(report("listen-1"))).resolves.toBeUndefined();
    await expect(sendOutbox()).resolves.toBeUndefined();
    expect(await readOutbox()).toEqual([]);
  });
});
