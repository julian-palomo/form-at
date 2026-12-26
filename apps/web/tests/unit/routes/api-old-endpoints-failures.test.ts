// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { sets as snapshot } from "@form-at/data/sets";
import { beforeEach, describe, expect, it } from "vitest";
import { Route as eventRoute, insertEvent } from "~/routes/api/event";
import { Route as signalRoute } from "~/routes/api/signal";
import { insertVisitSource, Route as visitSourceRoute } from "~/routes/api/visit-source";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// The three endpoints an older build sends to. 204 says stored, or refused for
// good; anything that wasn't stored this time must answer 503, because the
// phone's queue drops its entry on a success.

const set = snapshot[0];
if (!set) throw new Error("snapshot is empty");

type Handler = (args: { request: Request; context: unknown }) => Promise<Response>;
const handlerOf = (route: unknown) =>
  (route as { options: { server: { handlers: { POST: Handler } } } }).options.server.handlers.POST;

const ENDPOINTS = [
  {
    name: "/api/signal",
    post: handlerOf(signalRoute),
    table: "plays",
    body: (setId: string) => ({ setId, setTitle: "t", setArtist: "a", listenedSeconds: 42 }),
  },
  {
    name: "/api/event",
    post: handlerOf(eventRoute),
    table: "events",
    body: (setId: string) => ({ event_type: "share_click", is_standalone: true, set_id: setId }),
  },
  {
    name: "/api/visit-source",
    post: handlerOf(visitSourceRoute),
    table: "visit_sources",
    body: (setId: string) => ({ ref: null, referrerHost: null, landing: `sets/${setId}` }),
  },
];

let db: TestD1;
beforeEach(() => {
  db = createTestD1();
  db.raw
    .prepare(
      "INSERT INTO sets (id, title, artist, date, src, created_at) VALUES ('set-live', 't', 'a', '2026-12-05', 'x', 2)",
    )
    .run();
});

function failingOn(pattern: RegExp): D1Database {
  return {
    ...db,
    prepare: (sql: string) => {
      if (pattern.test(sql)) throw new Error("simulated D1 failure");
      return db.prepare(sql);
    },
  } as unknown as D1Database;
}

const send = (post: Handler, body: unknown, on: D1Database | undefined) =>
  post({
    request: new Request("https://formatglasgow.com/api", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    context: { cloudflare: { env: { DB: on } } },
  });

const rowsOf = (table: string) =>
  (db.raw.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

describe.each(ENDPOINTS)("POST $name", ({ post, table, body }) => {
  it("answers 204 once the row is stored", async () => {
    expect((await send(post, body(set.id), db)).status).toBe(204);
    expect(rowsOf(table)).toBe(1);
  });

  it("answers 503 when the insert fails", async () => {
    const response = await send(post, body(set.id), failingOn(new RegExp(`INTO ${table}`)));
    expect(response.status).toBe(503);
    expect(rowsOf(table)).toBe(0);
  });

  it("answers 503 when it can't read whether the set exists, and stores it on the next try", async () => {
    expect((await send(post, body("set-live"), failingOn(/FROM sets/))).status).toBe(503);
    expect(rowsOf(table)).toBe(0);
    expect((await send(post, body("set-live"), db)).status).toBe(204);
    expect(rowsOf(table)).toBe(1);
  });

  it("answers 503 with no database", async () => {
    expect((await send(post, body(set.id), undefined)).status).toBe(503);
  });

  it("answers 204 to what it refuses for good", async () => {
    expect((await send(post, "not json", db)).status).toBe(204);
    expect((await send(post, { nonsense: true }, db)).status).toBe(204);
  });
});

describe("on a database that doesn't have message_id yet", () => {
  // Its own tables, as they are before the migration, not schema.sql's.
  const old = new DatabaseSync(":memory:");
  old.exec(
    `CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, event_type TEXT NOT NULL, set_id TEXT, is_standalone INTEGER NOT NULL, created_at INTEGER NOT NULL, place TEXT);
     CREATE TABLE visit_sources (id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT, referrer_host TEXT, landing TEXT NOT NULL, created_at INTEGER NOT NULL);`,
  );
  const oldDb = {
    prepare: (sql: string) => ({
      bind: (...values: (string | number | null)[]) => ({
        run: async () => old.prepare(sql).run(...values),
      }),
    }),
  } as unknown as D1Database;

  it("stores an action and an arrival that come without a message id", async () => {
    await insertEvent(
      oldDb,
      { eventType: "app_launch", setId: null, isStandalone: true, place: null },
      5,
    );
    await insertVisitSource(oldDb, { ref: null, referrerHost: null, landing: "home" }, 5);
    expect(old.prepare("SELECT COUNT(*) AS n FROM events").get()).toEqual({ n: 1 });
    expect(old.prepare("SELECT COUNT(*) AS n FROM visit_sources").get()).toEqual({ n: 1 });
  });
});
