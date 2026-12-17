// @vitest-environment node
import type { PaidOrder } from "@form-at/data/tickets";
import { attachStripeSession, checkIn, confirmOrder, reserveSeat } from "@form-at/data/tickets";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  matchDoorEmails,
  parseDoorEmailQuery,
  readDoorEmailMatches,
  readDoorOrders,
  withoutEmails,
} from "~/data/door";
import { doorRowKey } from "~/utils/doorRows";
import { verifyAccessJwt } from "~/utils/verifyAccessJwt";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";

// What a door-only person's browser receives, against real SQLite. Only
// `verifyAccessJwt` is mocked, as in the ticket route tests.

vi.mock("~/utils/verifyAccessJwt", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/utils/verifyAccessJwt")>()),
  verifyAccessJwt: vi.fn(),
}));

const NOW = 1_800_000_000_000;

function order(overrides: Partial<PaidOrder>): PaidOrder {
  return {
    orderId: "o",
    ticketId: "t",
    seq: 0,
    quantity: 1,
    name: "Isla Grant",
    email: "isla@example.com",
    tierName: "general",
    amountPence: 1200,
    paidAt: NOW,
    checkedInAt: null,
    checkedInBy: null,
    ...overrides,
  };
}

describe("withoutEmails", () => {
  it("drops the buyer's email and the email of whoever checked the ticket in", () => {
    const rows = withoutEmails([order({ checkedInAt: NOW, checkedInBy: "staff@example.com" })]);
    expect(rows).toEqual([order({ email: null, checkedInAt: NOW, checkedInBy: null })]);
    expect(JSON.stringify(rows)).not.toContain("@");
  });
});

describe("matchDoorEmails", () => {
  const orders = [
    order({ orderId: "o1", ticketId: "t1", email: "isla@example.com" }),
    order({ orderId: "o2", ticketId: "t2", email: "Callum.Reid@example.com" }),
    order({ orderId: "o3", ticketId: null, email: "callum@other.test" }),
    order({ orderId: "o4", ticketId: "t4", email: null }),
  ];

  it("finds a row by its whole email, whatever the email's case", () => {
    expect(matchDoorEmails(orders, "callum.reid@example.com")).toEqual(["t2"]);
  });

  it("finds nothing for a piece of an email, so typing can't spell one out", () => {
    expect(matchDoorEmails(orders, "call")).toEqual([]);
    expect(matchDoorEmails(orders, "callum")).toEqual([]);
    expect(matchDoorEmails(orders, "callum.reid")).toEqual([]);
    expect(matchDoorEmails(orders, "callum.reid@")).toEqual([]);
    expect(matchDoorEmails(orders, "example.com")).toEqual([]);
    expect(matchDoorEmails(orders, "@example.com")).toEqual([]);
  });

  it("uses the order id for a paid order with no ticket yet", () => {
    expect(doorRowKey(order({ orderId: "o3", ticketId: null }))).toBe("o3");
  });

  it("treats % and _ as plain characters", () => {
    expect(matchDoorEmails(orders, "___")).toEqual([]);
    expect(matchDoorEmails(orders, "%%%")).toEqual([]);
  });
});

describe("parseDoorEmailQuery", () => {
  it("trims and lowercases a query of 3 to 100 characters", () => {
    expect(parseDoorEmailQuery("  Isla@ ")).toBe("isla@");
  });

  it.each([undefined, null, 42, {}, "", "ab", "  ab  ", "x".repeat(101)])("refuses %j", (input) => {
    expect(() => parseDoorEmailQuery(input)).toThrow();
  });
});

describe("the door's reads", () => {
  let db: TestD1;
  let env: {
    DB: D1Database;
    CF_ACCESS_TEAM_DOMAIN: string;
    CF_ACCESS_AUD: string;
    ADMIN_EMAILS: string;
  };

  function request(token: string | null = "a-token"): Request {
    return new Request("http://localhost/door", {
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
    vi.mocked(verifyAccessJwt).mockResolvedValue({ email: "friend@example.com" });

    await reserveSeat(db, {
      tierId: "format-004-early",
      orderId: "o1",
      quantity: 1,
      now: NOW - 60_000,
      expiresAt: NOW + 60_000,
    });
    await attachStripeSession(db, "o1", "cs_o1");
    const [ticketId] = await confirmOrder(db, {
      stripeSessionId: "cs_o1",
      email: "isla@example.com",
      name: "Isla Grant",
      paidAt: NOW - 30_000,
    });
    if (!ticketId) throw new Error("confirmOrder created no ticket");
    await checkIn(db, { ticketId, eventId: "format-004", by: "admin@example.com", now: NOW });
  });

  it("gives a door-only identity the list with names and no email anywhere", async () => {
    const read = await readDoorOrders(request(), env, "format-004");
    if (!read.ok) throw new Error("expected the list");
    expect(read.role).toBe("door");
    expect(read.orders.map((o) => o.name)).toEqual(["Isla Grant"]);
    expect(JSON.stringify(read.orders)).not.toContain("@");
  });

  it("gives an admin the list with emails", async () => {
    vi.mocked(verifyAccessJwt).mockResolvedValue({ email: "admin@example.com" });
    const read = await readDoorOrders(request(), env, "format-004");
    if (!read.ok) throw new Error("expected the list");
    expect(read.role).toBe("admin");
    expect(read.orders[0]?.email).toBe("isla@example.com");
    expect(read.orders[0]?.checkedInBy).toBe("admin@example.com");
  });

  it("finds a row by its whole email, returning its key only", async () => {
    const keys = await readDoorEmailMatches(request(), env, "format-004", "isla@example.com");
    expect(keys).toHaveLength(1);
    expect(JSON.stringify(keys)).not.toContain("@");
  });

  it("finds nothing for a piece of an email", async () => {
    expect(await readDoorEmailMatches(request(), env, "format-004", "isla@")).toEqual([]);
  });

  it("refuses an email search without an Access identity", async () => {
    expect(await readDoorEmailMatches(request(null), env, "format-004", "isla@")).toBeNull();
    vi.mocked(verifyAccessJwt).mockResolvedValue(null);
    expect(await readDoorEmailMatches(request(), env, "format-004", "isla@")).toBeNull();
  });
});
