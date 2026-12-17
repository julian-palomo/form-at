import { signTicketToken, verifyTicketToken } from "@form-at/data/ticketToken";
// @vitest-environment node
import type { PaidOrder } from "@form-at/data/tickets";
import { attachStripeSession, checkIn, confirmOrder, reserveSeat } from "@form-at/data/tickets";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildDoorCsv, handleDoorCsv } from "~/routes/api/tickets/door-csv";
import { verifyAccessJwt } from "~/utils/verifyAccessJwt";
import { type TestD1, createTestD1 } from "../../../../../packages/data/tests/helpers/sqliteD1";
import { DOOR_CALENDAR, NIGHT_TO_COME } from "./doorCalendar";

// The CSV is every buyer's name and email, so it gets the same Access check
// as the check-in endpoint (see api-tickets-check-in.test.ts for why only
// `verifyAccessJwt` is mocked).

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

const SECRET = "test-ticket-signing-secret-0123456789";

describe("buildDoorCsv", () => {
  it("writes the header and one row per ticket, with its seat, barcode and ISO check-in time", async () => {
    const csv = await buildDoorCsv(
      [order({}), order({ name: "Ada", ticketId: "t2", seq: 1, quantity: 2, checkedInAt: NOW })],
      SECRET,
    );
    expect(csv.split("\r\n")).toEqual([
      "name,email,tier,ticket,barcode,status,checked_in_at",
      `Isla Grant,isla@example.com,general,1 of 1,${await signTicketToken("t", SECRET)},not_checked_in,`,
      `Ada,isla@example.com,general,2 of 2,${await signTicketToken("t2", SECRET)},checked_in,${new Date(NOW).toISOString()}`,
      "",
    ]);
  });

  it("writes a barcode the check-in endpoint's verification accepts", async () => {
    const csv = await buildDoorCsv([order({ ticketId: "ticket-123" })], SECRET);
    const barcode = csv.split("\r\n")[1]?.split(",")[4] ?? "";
    expect(await verifyTicketToken(barcode, SECRET)).toBe("ticket-123");
  });

  it.each([undefined, "too-short"])(
    "leaves the barcode empty when the signing secret is %j",
    async (secret) => {
      const csv = await buildDoorCsv([order({})], secret);
      expect(csv.split("\r\n")[1]).toBe(
        "Isla Grant,isla@example.com,general,1 of 1,,not_checked_in,",
      );
    },
  );

  it("leaves a null name or email empty", async () => {
    const csv = await buildDoorCsv(
      [order({ name: null, email: null, ticketId: null, seq: null })],
      SECRET,
    );
    expect(csv.split("\r\n")[1]).toBe(",,general,,,not_checked_in,");
  });

  it("quotes commas and quotes, and defuses spreadsheet formulas", async () => {
    const csv = await buildDoorCsv(
      [
        order({ name: 'Reid, "Cal"' }),
        order({ name: "=HYPERLINK(1)" }),
        order({ name: "-1+2" }),
        order({ name: "@sum" }),
      ],
      SECRET,
    );
    const rows = csv.split("\r\n");
    expect(rows[1]).toMatch(/^"Reid, ""Cal""",/);
    expect(rows[2]).toMatch(/^'=HYPERLINK\(1\),/);
    expect(rows[3]).toMatch(/^'-1\+2,/);
    expect(rows[4]).toMatch(/^'@sum,/);
  });
});

describe("GET /api/tickets/door-csv", () => {
  let db: TestD1;
  let env: {
    DB: D1Database;
    CF_ACCESS_TEAM_DOMAIN: string;
    CF_ACCESS_AUD: string;
    ADMIN_EMAILS: string;
  };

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
    await checkIn(db, { ticketId, eventId: "format-004", by: "door@example.com", now: NOW });
  });

  function csvRequest(token: string | null = "a-token"): Request {
    return new Request("http://localhost/api/tickets/door-csv", {
      headers: token ? { "Cf-Access-Jwt-Assertion": token } : {},
    });
  }

  it("returns 401 without an Access JWT", async () => {
    const response = await handleDoorCsv(csvRequest(null), env, NOW, DOOR_CALENDAR);
    expect(response.status).toBe(401);
    expect(await response.text()).toBe("");
  });

  it("returns the paid orders as an uncacheable CSV attachment", async () => {
    const response = await handleDoorCsv(csvRequest(), env, NOW, DOOR_CALENDAR);

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="format-004-door.csv"',
    );
    expect(await response.text()).toBe(
      `name,email,tier,ticket,barcode,status,checked_in_at\r\nIsla Grant,isla@example.com,early,1 of 1,,checked_in,${new Date(NOW).toISOString()}\r\n`,
    );
  });

  it("fills the barcode column with the admin's signing secret", async () => {
    const response = await handleDoorCsv(
      csvRequest(),
      { ...env, TICKET_SIGNING_SECRET: SECRET },
      NOW,
      DOOR_CALENDAR,
    );
    const barcode = (await response.text()).split("\r\n")[1]?.split(",")[4] ?? "";
    expect(await verifyTicketToken(barcode, SECRET)).not.toBeNull();
  });

  it("lists the door night's tickets only, and names the file after it", async () => {
    const response = await handleDoorCsv(csvRequest(), env, NOW, [...DOOR_CALENDAR, NIGHT_TO_COME]);
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="format-next-door.csv"',
    );
    expect(await response.text()).toBe("name,email,tier,ticket,barcode,status,checked_in_at\r\n");
  });

  it("answers 409 no_door_night with no night in the calendar", async () => {
    const response = await handleDoorCsv(csvRequest(), env, NOW, []);
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "no_door_night" });
  });

  it("returns 503 when the database isn't bound", async () => {
    const response = await handleDoorCsv(
      csvRequest(),
      { ...env, DB: undefined },
      NOW,
      DOOR_CALENDAR,
    );
    expect(response.status).toBe(503);
  });

  it("answers a plain 404 to a door-only identity", async () => {
    vi.mocked(verifyAccessJwt).mockResolvedValue({ email: "friend@example.com" });
    const response = await handleDoorCsv(csvRequest(), env, NOW, DOOR_CALENDAR);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
  });

  it("treats everyone as door-only when the admin list is missing", async () => {
    const response = await handleDoorCsv(
      csvRequest(),
      { ...env, ADMIN_EMAILS: "" },
      NOW,
      DOOR_CALENDAR,
    );
    expect(response.status).toBe(404);
  });
});
