import { sets } from "@form-at/data/sets";
import { describe, expect, it, vi } from "vitest";
import { Route } from "~/routes/api/visit-source";

// Through the route's POST handler, with a D1 stand-in that keeps what the
// INSERT bound: a client can post anything, so the server checks every field
// again and stores only a tag, a host and a label.

const realSetId = sets[0]?.id;
if (!realSetId) throw new Error("test needs at least one set in the catalogue");

type Handler = (args: { request: Request; context: unknown }) => Promise<Response>;
const post = (Route.options as unknown as { server: { handlers: { POST: Handler } } }).server
  .handlers.POST;

type Insert = { sql: string; bound: unknown[] };

async function insertOf(payload: unknown): Promise<Insert | null> {
  const inserts: Insert[] = [];
  const db = {
    prepare: (sql: string) => ({
      bind: (...bound: unknown[]) => ({
        run: async () => {
          if (sql.startsWith("INSERT")) inserts.push({ sql, bound });
          return {};
        },
        first: async () => null,
        all: async () => ({ results: [] }),
      }),
      first: async () => null,
      all: async () => ({ results: [] }),
    }),
  };
  const res = await post({
    request: new Request("https://formatglasgow.com/api/visit-source", {
      method: "POST",
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    }),
    context: { cloudflare: { env: { DB: db } } },
  });
  expect(res.status).toBe(204);
  expect(inserts.length).toBeLessThanOrEqual(1);
  return inserts[0] ?? null;
}

describe("POST /api/visit-source", () => {
  it("stores a tag, a host and a landing label", async () => {
    const insert = await insertOf({
      ref: "instagram",
      referrerHost: "l.instagram.com",
      landing: "sets",
    });
    expect(insert?.sql).toMatch(
      /^INSERT INTO visit_sources \(ref, referrer_host, landing, created_at\)/,
    );
    expect(insert?.bound.slice(0, 3)).toEqual(["instagram", "l.instagram.com", "sets"]);
  });

  // To the hour, so a row can't be matched by its time to a play or an event
  // written in the same moment.
  it("stores the hour of the arrival, not the moment", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-09T21:47:13.456Z"));
    try {
      const insert = await insertOf({ ref: "instagram", referrerHost: null, landing: "home" });
      expect(insert?.bound[3]).toBe(Date.parse("2027-01-09T21:00:00.000Z"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("stores nothing for the payment page's host or a host with a trailing dot", async () => {
    expect(
      await insertOf({ ref: null, referrerHost: "checkout.stripe.com", landing: "tickets" }),
    ).toBeNull();
    expect(
      await insertOf({ ref: null, referrerHost: "formatglasgow.com.", landing: "home" }),
    ).toBeNull();
  });

  it("drops an invalid tag and keeps the host", async () => {
    const insert = await insertOf({ ref: "not valid", referrerHost: "t.co", landing: "home" });
    expect(insert?.bound.slice(0, 3)).toEqual([null, "t.co", "home"]);
  });

  it("drops a host that carries a path and keeps the tag", async () => {
    const insert = await insertOf({
      ref: "whatsapp",
      referrerHost: "instagram.com/p/abc",
      landing: "home",
    });
    expect(insert?.bound.slice(0, 3)).toEqual(["whatsapp", null, "home"]);
  });

  it("stores a direct arrival, with no tag and no host, under its landing", async () => {
    const explicit = await insertOf({ ref: null, referrerHost: null, landing: "home" });
    expect(explicit?.bound.slice(0, 3)).toEqual([null, null, "home"]);
    const missing = await insertOf({ landing: "sets" });
    expect(missing?.bound.slice(0, 3)).toEqual([null, null, "sets"]);
    const empty = await insertOf({});
    expect(empty?.bound.slice(0, 3)).toEqual([null, null, "other"]);
    const invalidTag = await insertOf({ ref: "no good", referrerHost: null, landing: "home" });
    expect(invalidTag?.bound.slice(0, 3)).toEqual([null, null, "home"]);
  });

  it("stores nothing when the host was sent but isn't one to store, and there is no valid tag", async () => {
    expect(await insertOf({ ref: "no good", referrerHost: "a/b", landing: "home" })).toBeNull();
    expect(await insertOf({ ref: null, referrerHost: 42, landing: "home" })).toBeNull();
  });

  it.each(["text", 42, null, []])(
    "stores nothing for a body that isn't an object (%j)",
    async (body) => {
      expect(await insertOf(body)).toBeNull();
    },
  );

  it("stores nothing for the site's own host", async () => {
    expect(
      await insertOf({ ref: null, referrerHost: "formatglasgow.com", landing: "home" }),
    ).toBeNull();
  });

  it("keeps a set's page as its landing only for a set that exists", async () => {
    const known = await insertOf({
      ref: "story",
      referrerHost: null,
      landing: `sets/${realSetId}`,
    });
    expect(known?.bound[2]).toBe(`sets/${realSetId}`);
    const unknown = await insertOf({ ref: "story", referrerHost: null, landing: "sets/not-a-set" });
    expect(unknown?.bound[2]).toBe("sets");
  });

  it.each(["/tickets/eyJ0b2tlbiJ9.sig", "tickets/eyJ0b2tlbiJ9.sig", "whatever", 42, null])(
    "stores `other` for a landing it doesn't know (%j)",
    async (landing) => {
      const insert = await insertOf({ ref: "instagram", referrerHost: null, landing });
      expect(insert?.bound[2]).toBe("other");
    },
  );

  it.each(["not json", "null", "42", '"text"'])(
    "answers 204 and stores nothing for %s",
    async (body) => {
      expect(await insertOf(body)).toBeNull();
    },
  );
});
