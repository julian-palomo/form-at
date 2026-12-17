// @vitest-environment node
import { attachStripeSession, checkIn, confirmOrder, reserveSeat } from "@form-at/data/tickets";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSales } from "~/data/sales";
import { salesTotals } from "~/utils/salesTotals";
import { verifyAccessJwt } from "~/utils/verifyAccessJwt";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// The sales list's reads and totals against real SQLite built from
// apps/web/schema.sql, which seeds Form:at 004's tiers: early 15 at £8,
// second 15 at £10, general 120 at £12. Only `verifyAccessJwt` is mocked, as
// in the ticket route tests.

vi.mock("~/utils/verifyAccessJwt", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/utils/verifyAccessJwt")>()),
  verifyAccessJwt: vi.fn(),
}));

const NOW = 1_800_000_000_000;
/** What a request that may not read the page gets: no night, no count, no order. */
const NOTHING = {
  nights: [],
  night: null,
  went: null,
  tiers: null,
  money: null,
  soldDays: null,
  cameIn: null,
  repeat: null,
  orders: null,
};
const MINUTE = 60_000;
const HOLD = 35 * MINUTE;

let db: TestD1;
let env: {
  DB: D1Database;
  CF_ACCESS_TEAM_DOMAIN: string;
  CF_ACCESS_AUD: string;
  ADMIN_EMAILS: string;
};

function reserve(tierId: string, orderId: string, quantity: number, at: number) {
  return reserveSeat(db, {
    tierId,
    orderId,
    quantity,
    ipHash: `ip-${orderId}`,
    now: at,
    expiresAt: at + HOLD,
  });
}

/** A paid order of `quantity` tickets; returns their ids. */
async function buy(tierId: string, orderId: string, quantity: number, at: number) {
  await reserve(tierId, orderId, quantity, at);
  await attachStripeSession(db, orderId, `cs_${orderId}`);
  return confirmOrder(db, {
    stripeSessionId: `cs_${orderId}`,
    email: `${orderId}@example.com`,
    name: `Buyer ${orderId}`,
    paidAt: at + MINUTE,
  });
}

function request(token: string | null = "a-token"): Request {
  return new Request("http://localhost/tickets", {
    headers: token ? { "Cf-Access-Jwt-Assertion": token } : {},
  });
}

beforeEach(async () => {
  db = createTestD1();
  env = {
    DB: db,
    CF_ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com",
    CF_ACCESS_AUD: "test-aud",
    ADMIN_EMAILS: "admin@example.com",
  };
  vi.mocked(verifyAccessJwt).mockReset();
  vi.mocked(verifyAccessJwt).mockResolvedValue({ email: "admin@example.com" });

  // early: 3 tickets paid (one in), 2 held by an open checkout, 1 refunded.
  const ids = await buy("format-004-early", "o1", 3, NOW - 60 * MINUTE);
  await checkIn(db, {
    ticketId: ids[0] as string,
    eventId: "format-004",
    by: "door@example.com",
    now: NOW - MINUTE,
  });
  await reserve("format-004-early", "o2", 2, NOW - 5 * MINUTE);
  await buy("format-004-early", "o3", 1, NOW - 50 * MINUTE);
  db.raw.prepare("UPDATE ticket_orders SET status = 'refunded' WHERE id = 'o3'").run();
  // second: a checkout whose hold lapsed, still pending.
  await reserve("format-004-second", "o4", 4, NOW - 2 * HOLD);
});

describe("salesTotals on a seeded database", () => {
  it("counts tickets, not orders, and grosses only paid orders", async () => {
    const { orders, tiers } = await readSales(request(), env, NOW, undefined);

    expect(tiers?.map((t) => ({ name: t.name, paid: t.paid, held: t.held, left: t.left }))).toEqual(
      [
        { name: "early", paid: 3, held: 2, left: 10 },
        { name: "second", paid: 0, held: 0, left: 15 },
        { name: "general", paid: 0, held: 0, left: 120 },
      ],
    );
    expect(salesTotals(tiers, orders)).toEqual({
      sold: 3,
      left: 145,
      // o1's 3 × £8. The refunded order and both pending ones don't count.
      grossPence: 2400,
    });
  });

  it("lists every order newest first, one row per order", async () => {
    const { orders } = await readSales(request(), env, NOW, undefined);
    expect(orders?.map((o) => [o.orderId, o.status, o.quantity, o.ticketsIn])).toEqual([
      ["o2", "pending", 2, 0],
      ["o3", "refunded", 1, 0],
      ["o1", "paid", 3, 1],
      ["o4", "pending", 4, 0],
    ]);
  });

  it("gives null totals for what it couldn't read", () => {
    expect(salesTotals(null, null)).toEqual({ sold: null, left: null, grossPence: null });
  });
});

describe("readSales and the night", () => {
  // Form:at 004 was on 5 Dec 2026 and NOW is in January 2027: a past night.
  it("shows the newest night that has tiers when none is asked for", async () => {
    const read = await readSales(request(), env, NOW, undefined);
    expect(read.nights.map((night) => night.id)).toEqual(["format-004"]);
    expect(read.night).toMatchObject({ id: "format-004", label: "004 · 5 Dec", isPast: true });
  });

  it("falls back to the default night for one that has no tiers", async () => {
    const read = await readSales(request(), env, NOW, "format-999");
    expect(read.night?.id).toBe("format-004");
  });

  it("reads the night asked for, and only its orders", async () => {
    db.raw
      .prepare(
        "INSERT INTO ticket_tiers (id, event_id, name, price_pence, cap, sort_order) VALUES ('format-003-early', 'format-003', 'early', 700, 50, 1)",
      )
      .run();
    await buy("format-003-early", "old1", 2, NOW - 200 * 24 * 60 * MINUTE);
    const read = await readSales(request(), env, NOW, "format-003");
    expect(read.nights.map((night) => night.id)).toEqual(["format-004", "format-003"]);
    expect(read.night?.id).toBe("format-003");
    expect(read.orders?.map((order) => order.orderId)).toEqual(["old1"]);
    expect(read.money?.onlinePence).toBe(1400);
    expect(read.repeat).toEqual({ kind: "first" });
  });

  it("answers each question of a past night", async () => {
    const read = await readSales(request(), env, NOW, undefined);
    expect(read.went).toMatchObject({ paid: 3, checkedIn: 1, door: { cash: 0, card: 0 } });
    expect(read.money?.onlinePence).toBe(2400);
    expect(read.soldDays?.tickets).toBe(3);
    // The one scan is in January, weeks after the night: not someone coming in.
    expect(read.cameIn).toEqual({ slots: [], people: 0 });
    expect(read.repeat).toEqual({ kind: "first" });
  });

  it("reads no door hours for a night still to come", async () => {
    const before = Date.UTC(2026, 10, 14);
    const read = await readSales(request(), env, before, undefined);
    expect(read.night?.isPast).toBe(false);
    expect(read.went).toBeNull();
    expect(read.cameIn).toBeNull();
    expect(read.tiers).not.toBeNull();
  });

  it("keeps the other blocks when one read fails", async () => {
    db.raw.exec("DROP TABLE door_sales");
    const read = await readSales(request(), env, NOW, undefined);
    expect(read.money).toBeNull();
    expect(read.cameIn).toBeNull();
    expect(read.soldDays?.tickets).toBe(3);
    expect(read.orders).toHaveLength(4);
  });
});

describe("readSales", () => {
  it("reads nothing without an Access JWT", async () => {
    const prepare = vi.spyOn(db, "prepare");
    expect(await readSales(request(null), env, NOW, undefined)).toEqual(NOTHING);
    expect(verifyAccessJwt).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
  });

  it("reads nothing for a door-only identity", async () => {
    vi.mocked(verifyAccessJwt).mockResolvedValue({ email: "friend@example.com" });
    const prepare = vi.spyOn(db, "prepare");
    expect(await readSales(request(), env, NOW, undefined)).toEqual(NOTHING);
    expect(prepare).not.toHaveBeenCalled();
  });

  it("reads nothing when the JWT doesn't verify", async () => {
    vi.mocked(verifyAccessJwt).mockResolvedValue(null);
    expect(await readSales(request(), env, NOW, undefined)).toEqual(NOTHING);
  });
});
