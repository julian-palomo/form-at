// The door list: every paid order of the door night (utils/doorNight.ts,
// picked from the calendar at request time), read with the shared
// `listPaidOrders` query. Unlike the dashboard's aggregates this is every
// buyer's name and email, so the loader verifies the Access identity itself
// instead of relying on Access gating the page load. A door-only person (see
// utils/accessRole.ts) gets the same rows with every email removed, and finds
// a buyer by their whole email through `searchDoorEmails`, which answers with row keys.
import { getEvent } from "@form-at/data/events";
import { type PaidOrder, listPaidOrders } from "@form-at/data/tickets";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { type AccessEnv, identifyAccessRequest } from "~/utils/accessIdentity";
import { type AccessRole, type RoleEnv, roleFor } from "~/utils/accessRole";
import { pickDoorNight } from "~/utils/doorNight";
import { MIN_EMAIL_QUERY, doorRowKey } from "~/utils/doorRows";
import { type DoorSummary, readDoorSummary } from "./door-sales";

/** The night the door page works on, as the page names it. */
export type DoorNight = { id: string; title: string; date: string };

export type DoorPageData = {
  /** null when the calendar has no night at all; the page then has nothing to run. */
  night: DoorNight | null;
  /** null when the list couldn't be read; the page never shows it as empty. */
  orders: PaidOrder[] | null;
  /** The door sales numbers; `no_price` while no door price is set for the
   *  night (an admin's first price creates it); null when they couldn't be read. */
  door: DoorSummary | "no_price" | null;
  /** How many people the night's venue holds; null when its event gives none. */
  capacity: number | null;
  /** Decides what the page offers: a door-only person gets no emails, no CSV
   *  and no price change. `admin` only outside Cloudflare, with sample data;
   *  `door` when the identity can't be read. */
  role: AccessRole;
  isSampleData: boolean;
};

type DoorEnv = AccessEnv & RoleEnv & { DB?: D1Database };

// Shown only when the app runs outside Cloudflare entirely (plain `vite dev`,
// the e2e server), same gate as admin-stats.ts's `pickStatsForMissingDb`. It
// holds made-up buyers, so it never stands in for real data.
const SAMPLE_PAID_AT = Date.UTC(2026, 10, 9, 12, 0);
const SAMPLE_DOOR_ORDERS: PaidOrder[] = [
  {
    orderId: "sample-1",
    ticketId: "sample-ticket-1",
    seq: 0,
    quantity: 1,
    name: "Ada Morrison",
    email: "ada@example.com",
    tierName: "early",
    amountPence: 800,
    paidAt: SAMPLE_PAID_AT,
    checkedInAt: Date.UTC(2026, 11, 5, 23, 42),
    checkedInBy: "door@example.com",
  },
  {
    orderId: "sample-2",
    ticketId: "sample-ticket-2",
    seq: 0,
    quantity: 2,
    name: "Callum Reid",
    email: "callum.reid@example.com",
    tierName: "second",
    amountPence: 2000,
    paidAt: SAMPLE_PAID_AT,
    checkedInAt: null,
    checkedInBy: null,
  },
  {
    orderId: "sample-2",
    ticketId: "sample-ticket-2b",
    seq: 1,
    quantity: 2,
    name: "Callum Reid",
    email: "callum.reid@example.com",
    tierName: "second",
    amountPence: 2000,
    paidAt: SAMPLE_PAID_AT,
    checkedInAt: null,
    checkedInBy: null,
  },
  {
    orderId: "sample-3",
    ticketId: "sample-ticket-3",
    seq: 0,
    quantity: 1,
    name: "Isla Grant",
    email: "isla@example.com",
    tierName: "general",
    amountPence: 1200,
    paidAt: SAMPLE_PAID_AT,
    checkedInAt: null,
    checkedInBy: null,
  },
  {
    orderId: "sample-4",
    ticketId: "sample-ticket-4",
    seq: 0,
    quantity: 1,
    name: null,
    email: "no-name@example.com",
    tierName: "general",
    amountPence: 1200,
    paidAt: SAMPLE_PAID_AT,
    checkedInAt: null,
    checkedInBy: null,
  },
];

const SAMPLE_EVENT = getEvent("format-004");
const SAMPLE_NIGHT: DoorNight = {
  id: "format-004",
  title: SAMPLE_EVENT?.title ?? "Form:at 004",
  date: SAMPLE_EVENT?.date ?? "2026-12-05",
};
const SAMPLE_CAPACITY = 300;

const SAMPLE_DOOR_SUMMARY: DoorSummary = {
  pricePence: 1200,
  cash: 7,
  card: 4,
  expectedCashPence: 8400,
};

export type DoorOrdersRead =
  | { ok: true; role: AccessRole; orders: PaidOrder[] }
  | { ok: false; reason: "unauthorized" | "unavailable" };

/**
 * The rows a door-only person's browser receives: no buyer's email, and no
 * email of whoever checked a ticket in.
 */
export function withoutEmails(orders: PaidOrder[]): PaidOrder[] {
  return orders.map((order) => ({ ...order, email: null, checkedInBy: null }));
}

/**
 * The door list for a request, after verifying its Access identity, already
 * cut down to what that identity's role may see. `unavailable` covers a
 * missing DB binding and a failed query. Shared by the page loader and the
 * CSV route so both apply the same check.
 */
export async function readDoorOrders(
  request: Request,
  env: DoorEnv | undefined,
  nightId: string,
): Promise<DoorOrdersRead> {
  const identity = await identifyAccessRequest(request, env);
  if (!identity) return { ok: false, reason: "unauthorized" };
  const role = roleFor(identity.email, env?.ADMIN_EMAILS);
  const db = env?.DB;
  if (!db) return { ok: false, reason: "unavailable" };
  try {
    const orders = await listPaidOrders(db, nightId);
    return { ok: true, role, orders: role === "admin" ? orders : withoutEmails(orders) };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

const MAX_EMAIL_QUERY = 100;

/**
 * Narrows what the browser sent to a search text: a string of 3 to 100
 * characters once trimmed, lowercased. Throws on anything else. The minimum
 * keeps one or two letters from matching most of the list.
 */
export function parseDoorEmailQuery(input: unknown): string {
  if (typeof input !== "string") throw new Error("invalid query");
  const query = input.trim().toLowerCase();
  if (query.length < MIN_EMAIL_QUERY || query.length > MAX_EMAIL_QUERY) {
    throw new Error("invalid query");
  }
  return query;
}

/**
 * The keys of the rows whose email is exactly `query` (already lowercased).
 * Never a looser match: an answer to a piece of an email would let someone
 * spell a buyer's email out one letter at a time.
 */
export function matchDoorEmails(orders: PaidOrder[], query: string): string[] {
  return orders.filter((o) => o.email?.toLowerCase() === query).map(doorRowKey);
}

/**
 * Which rows of the door list `query` names by their buyer's email, as row
 * keys: the answer carries no email. Verifies the Access identity itself,
 * like every read of buyer data. null when it can't be read or isn't allowed.
 */
export async function readDoorEmailMatches(
  request: Request,
  env: DoorEnv | undefined,
  nightId: string,
  query: string,
): Promise<string[] | null> {
  const identity = await identifyAccessRequest(request, env);
  const db = env?.DB;
  if (!identity || !db) return null;
  try {
    return matchDoorEmails(await listPaidOrders(db, nightId), query);
  } catch {
    return null;
  }
}

export const fetchDoorPageData = createServerFn({ method: "GET" }).handler(
  async ({ context }): Promise<DoorPageData> => {
    const cf = (context as unknown as Record<string, unknown>).cloudflare as
      | { env: DoorEnv; hasCloudflareEnv: boolean }
      | undefined;
    if (!cf?.hasCloudflareEnv) {
      // Fixed to Form:at 004 and its 300, never picked from the calendar, so
      // the sample door reads the same whichever nights are announced.
      return {
        night: SAMPLE_NIGHT,
        orders: SAMPLE_DOOR_ORDERS,
        door: SAMPLE_DOOR_SUMMARY,
        capacity: SAMPLE_CAPACITY,
        role: "admin",
        isSampleData: true,
      };
    }
    const event = pickDoorNight(new Date());
    if (!event) {
      return {
        night: null,
        orders: null,
        door: null,
        capacity: null,
        role: "door",
        isSampleData: false,
      };
    }
    const night: DoorNight = { id: event.id, title: event.title, date: event.date };
    const capacity = event.capacity ?? null;
    const read = await readDoorOrders(getRequest(), cf.env, night.id);
    const db = cf.env.DB;
    if (!read.ok || !db) {
      // Couldn't tell who is asking: offer the least.
      return { night, orders: null, door: null, capacity, role: "door", isSampleData: false };
    }
    let door: DoorSummary | "no_price" | null;
    try {
      door = (await readDoorSummary(db, night.id)) ?? "no_price";
    } catch {
      door = null;
    }
    return { night, orders: read.orders, door, capacity, role: read.role, isSampleData: false };
  },
);

// The door list's search by email for a door-only person, whose browser holds
// no emails to search. A POST, so the typed text stays out of URLs and logs.
// An empty answer covers "no match" and "couldn't read": the list still
// filters by name on its own.
export const searchDoorEmails = createServerFn({ method: "POST" })
  .inputValidator(parseDoorEmailQuery)
  .handler(async ({ data, context }): Promise<string[]> => {
    const cf = (context as unknown as Record<string, unknown>).cloudflare as
      | { env: DoorEnv; hasCloudflareEnv: boolean }
      | undefined;
    if (!cf?.hasCloudflareEnv) return matchDoorEmails(SAMPLE_DOOR_ORDERS, data);
    const night = pickDoorNight(new Date());
    if (!night) return [];
    return (await readDoorEmailMatches(getRequest(), cf.env, night.id, data)) ?? [];
  });
