// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { readCameInTimes, readMoney, readNightIds, readRepeat, readSoldTimes } from "~/data/nights";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// The Nights page's reads against real SQLite built from apps/web/schema.sql,
// which seeds Form:at 004's tiers (early £8, second £10, general £12) and its
// door price.

const NIGHT = "format-004";
const OTHER = "format-003";
const T0 = Date.UTC(2026, 10, 10, 10);

let db: TestD1;
let seq = 0;

type OrderInput = {
  night?: string;
  tier?: string;
  quantity?: number;
  pence?: number;
  status?: "paid" | "pending" | "expired" | "refunded";
  email?: string | null;
  paidAt?: number | null;
  /** When each ticket was let in; a null is a ticket never scanned. */
  letIn?: (number | null)[];
};

function order({
  night = NIGHT,
  tier = `${night}-early`,
  quantity = 1,
  pence = 800 * quantity,
  status = "paid",
  email = "someone@example.com",
  paidAt = T0,
  letIn = [],
}: OrderInput = {}) {
  seq += 1;
  const id = `order-${seq}`;
  db.raw
    .prepare(
      `INSERT INTO ticket_orders (id, event_id, tier_id, email, name, amount_pence, status, created_at, expires_at, paid_at, quantity)
       VALUES (?, ?, ?, ?, 'A Buyer', ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      night,
      tier,
      email,
      pence,
      status,
      T0,
      T0 + 1,
      status === "paid" ? paidAt : null,
      quantity,
    );
  if (status !== "paid") return id;
  for (let seat = 0; seat < quantity; seat += 1) {
    db.raw
      .prepare("INSERT INTO tickets (id, order_id, seq, checked_in_at) VALUES (?, ?, ?, ?)")
      .run(`${id}-${seat}`, id, seat, letIn[seat] ?? null);
  }
  return id;
}

function tier(night: string, name: string, pricePence: number, sortOrder: number) {
  db.raw
    .prepare(
      "INSERT INTO ticket_tiers (id, event_id, name, price_pence, cap, sort_order) VALUES (?, ?, ?, ?, 50, ?)",
    )
    .run(`${night}-${name}`, night, name, pricePence, sortOrder);
}

function doorSale(method: "cash" | "card", pricePence: number, at: number, night = NIGHT) {
  seq += 1;
  db.raw
    .prepare(
      "INSERT INTO door_sales (id, event_id, method, price_pence, created_at, created_by) VALUES (?, ?, ?, ?, ?, 'door@example.com')",
    )
    .run(`door-${seq}`, night, method, pricePence, at);
}

beforeEach(() => {
  db = createTestD1();
  seq = 0;
  tier(OTHER, "early", 700, 1);
});

describe("readNightIds", () => {
  it("lists each night that has tiers once, and no night without one", async () => {
    order({ night: "format-002", tier: `${NIGHT}-early` });
    expect((await readNightIds(db)).sort()).toEqual([OTHER, NIGHT]);
  });
});

describe("readMoney", () => {
  it("counts tickets and pounds of paid orders per tier, in sale order, a tier with none as zero", async () => {
    order({ quantity: 3 });
    order({ tier: `${NIGHT}-second`, quantity: 2, pence: 2000 });
    const money = await readMoney(db, NIGHT);
    expect(money.tiers).toEqual([
      { name: "early", pricePence: 800, tickets: 3, pence: 2400 },
      { name: "second", pricePence: 1000, tickets: 2, pence: 2000 },
      { name: "general", pricePence: 1200, tickets: 0, pence: 0 },
    ]);
    expect(money.onlinePence).toBe(4400);
  });

  it("leaves out refunded and unpaid orders, and another night's", async () => {
    order();
    order({ status: "refunded" });
    order({ status: "pending" });
    order({ status: "expired" });
    order({ night: OTHER, pence: 700 });
    const money = await readMoney(db, NIGHT);
    expect(money.tiers[0]).toMatchObject({ tickets: 1, pence: 800 });
    expect(money.onlinePence).toBe(800);
  });

  it("keeps cash and card apart, each at the price on its own row", async () => {
    doorSale("cash", 1200, T0);
    doorSale("cash", 1000, T0);
    doorSale("card", 1200, T0);
    doorSale("card", 1200, T0, OTHER);
    expect((await readMoney(db, NIGHT)).door).toEqual({
      cash: { people: 2, pence: 2200 },
      card: { people: 1, pence: 1200 },
    });
  });

  it("reads a night with a door price and no door sale as a real zero", async () => {
    expect((await readMoney(db, NIGHT)).door).toEqual({
      cash: { people: 0, pence: 0 },
      card: { people: 0, pence: 0 },
    });
  });

  it("has no door numbers, never zero, for a night with no door price set up", async () => {
    order({ night: OTHER, pence: 700 });
    const money = await readMoney(db, OTHER);
    expect(money.door).toBeNull();
    expect(money.onlinePence).toBe(700);
  });
});

describe("readSoldTimes", () => {
  it("gives each paid order's time, tickets and tier, and nothing else's", async () => {
    order({ quantity: 3, paidAt: T0 + 5 });
    order({ tier: `${NIGHT}-second`, pence: 1000, paidAt: T0 + 9 });
    order({ status: "refunded" });
    order({ status: "pending" });
    order({ night: OTHER });
    const rows = await readSoldTimes(db, NIGHT);
    expect(rows.sort((a, b) => a.paidAt - b.paidAt)).toEqual([
      { paidAt: T0 + 5, quantity: 3, sortOrder: 1, pricePence: 800 },
      { paidAt: T0 + 9, quantity: 1, sortOrder: 2, pricePence: 1000 },
    ]);
  });
});

describe("readCameInTimes", () => {
  const window = { fromMs: T0, toMs: T0 + 1000 };

  it("joins tickets let in and door sales, and leaves out a ticket never scanned", async () => {
    order({ quantity: 3, letIn: [T0 + 10, null, T0 + 30] });
    doorSale("cash", 1200, T0 + 20);
    expect((await readCameInTimes(db, NIGHT, window)).sort()).toEqual([T0 + 10, T0 + 20, T0 + 30]);
  });

  it("leaves out another night's, a refunded order's, and anything outside the night", async () => {
    order({ night: OTHER, letIn: [T0 + 10] });
    doorSale("card", 1200, T0 + 10, OTHER);
    const refunded = order({ letIn: [T0 + 10] });
    db.raw.prepare("UPDATE ticket_orders SET status = 'refunded' WHERE id = ?").run(refunded);
    order({ letIn: [T0 - 1] });
    doorSale("cash", 1200, T0 + 1000);
    expect(await readCameInTimes(db, NIGHT, window)).toEqual([]);
  });

  it("counts every time for a night with no window", async () => {
    order({ letIn: [T0 - 500] });
    expect(await readCameInTimes(db, NIGHT, null)).toEqual([T0 - 500]);
  });
});

describe("readRepeat", () => {
  it("is the first night with no earlier night", async () => {
    order();
    expect(await readRepeat(db, NIGHT, [])).toEqual({ kind: "first" });
  });

  it("is the first night when the earlier night's only order was refunded", async () => {
    order({ email: "ada@example.com" });
    order({ night: OTHER, email: "ada@example.com", status: "refunded" });
    expect(await readRepeat(db, NIGHT, [OTHER])).toEqual({ kind: "first" });
  });

  it("counts a buyer once across orders, whatever the case or outer spaces", async () => {
    order({ email: "Ada@Example.com" });
    order({ email: " ada@example.com " });
    order({ email: "bea@example.com" });
    order({ email: null });
    order({ night: OTHER, email: "ada@example.com" });
    expect(await readRepeat(db, NIGHT, [OTHER])).toEqual({
      kind: "counted",
      buyers: 2,
      repeated: 1,
    });
  });

  it("counts only nights it is given as earlier, and only this night's paid buyers", async () => {
    order({ email: "ada@example.com" });
    order({ email: "cy@example.com", status: "refunded" });
    order({ night: OTHER, email: "cy@example.com" });
    tier("format-002", "early", 600, 1);
    order({ night: "format-002", email: "ada@example.com" });
    expect(await readRepeat(db, NIGHT, [OTHER])).toEqual({
      kind: "counted",
      buyers: 1,
      repeated: 0,
    });
  });
});
