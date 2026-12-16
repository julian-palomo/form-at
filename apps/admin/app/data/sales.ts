// The page's read for admin /tickets, the Nights section: the nights that
// have tiers, and for the chosen one its counts, money and every order.
// Every order's name and email are on it, so the loader verifies the Access
// identity itself, like /door's.
import { type EventOrder, type TicketTier, getActiveTier, listOrders } from "@form-at/data/tickets";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { type AccessEnv, identifyAccessRequest } from "~/utils/accessIdentity";
import { type RoleEnv, assertAdminRole, roleFor } from "~/utils/accessRole";
import { type CameIn, type SoldDays, nightWindow, toCameIn, toSoldDays } from "~/utils/nightTimes";
import { type Night, earlierNights, parseNightQuery, pickNight, toNightList } from "~/utils/nights";
import {
  type NightMoney,
  type Repeat,
  readCameInTimes,
  readMoney,
  readNightIds,
  readRepeat,
  readSoldTimes,
} from "./nights";
import { type LastNight, orNull, readLastNight } from "./overview";
import {
  SAMPLE_PAST_CAME_IN,
  SAMPLE_PAST_MONEY,
  SAMPLE_PAST_NIGHT_ID,
  SAMPLE_PAST_ORDERS,
  SAMPLE_PAST_REPEAT,
  SAMPLE_PAST_SOLD,
  SAMPLE_PAST_WENT,
} from "./sample-nights";

/** One order, which may hold several tickets. */
export type SalesOrder = EventOrder;

/** A tier's counts, all in tickets (an order of 3 is 3), from `getActiveTier`. */
export type SalesTier = Pick<TicketTier, "id" | "name" | "cap" | "paid" | "held" | "left">;

/** What the page shows for the chosen night. Each block is null when it couldn't be read. */
export type NightRead = {
  /** The nights that have tiers, newest first; empty when they couldn't be read. */
  nights: Night[];
  night: Night | null;
  /** Who came in; read only for a past night. */
  went: LastNight | null;
  /** null when the tiers couldn't be read. */
  tiers: SalesTier[] | null;
  money: NightMoney | null;
  /** Tickets sold per day; no days when nothing is sold. */
  soldDays: SoldDays | null;
  /** People per half hour; read only for a past night. */
  cameIn: CameIn | null;
  repeat: Repeat | null;
  /** null when the orders couldn't be read; never shown as an empty list. */
  orders: SalesOrder[] | null;
};

export type SalesPageData = NightRead & {
  /** Server time of the read, so "holding until" and "lapsed" agree with it. */
  now: number;
  isSampleData: boolean;
};

type SalesEnv = AccessEnv & RoleEnv & { DB?: D1Database };

// Shown only when the app runs outside Cloudflare entirely (plain `vite dev`,
// the e2e server), same gate as admin-stats.ts's `pickStatsForMissingDb`. It
// holds made-up buyers, so it never stands in for real data.
const SAMPLE_NOW = Date.UTC(2026, 10, 14, 21, 30);
const MINUTE = 60_000;

const SAMPLE_ORDERS: SalesOrder[] = [
  {
    orderId: "sample-5",
    name: "Morven Bell",
    email: "morven@example.com",
    tierName: "second",
    quantity: 2,
    amountPence: 2000,
    createdAt: SAMPLE_NOW - 4 * MINUTE,
    paidAt: null,
    expiresAt: SAMPLE_NOW + 31 * MINUTE,
    status: "pending",
    ticketsIn: 0,
  },
  {
    orderId: "sample-4",
    name: "Isla Grant",
    email: "isla@example.com",
    tierName: "second",
    quantity: 3,
    amountPence: 3000,
    createdAt: SAMPLE_NOW - 25 * MINUTE,
    paidAt: SAMPLE_NOW - 23 * MINUTE,
    expiresAt: SAMPLE_NOW + 10 * MINUTE,
    status: "paid",
    ticketsIn: 1,
  },
  {
    orderId: "sample-3",
    name: null,
    email: "no-name@example.com",
    tierName: "second",
    quantity: 1,
    amountPence: 1000,
    createdAt: SAMPLE_NOW - 50 * MINUTE,
    paidAt: null,
    expiresAt: SAMPLE_NOW - 15 * MINUTE,
    status: "pending",
    ticketsIn: 0,
  },
  {
    orderId: "sample-2",
    name: "Callum Reid",
    email: "callum.reid@example.com",
    tierName: "early",
    quantity: 1,
    amountPence: 800,
    createdAt: SAMPLE_NOW - 3 * 24 * 60 * MINUTE,
    paidAt: SAMPLE_NOW - 3 * 24 * 60 * MINUTE,
    expiresAt: SAMPLE_NOW - 3 * 24 * 60 * MINUTE + 35 * MINUTE,
    status: "refunded",
    ticketsIn: 0,
  },
  {
    orderId: "sample-1",
    name: "Ada Morrison",
    email: "ada@example.com",
    tierName: "early",
    quantity: 1,
    amountPence: 800,
    createdAt: SAMPLE_NOW - 4 * 24 * 60 * MINUTE,
    paidAt: SAMPLE_NOW - 4 * 24 * 60 * MINUTE,
    expiresAt: SAMPLE_NOW - 4 * 24 * 60 * MINUTE + 35 * MINUTE,
    status: "expired",
    ticketsIn: 0,
  },
];

// Matches SAMPLE_ORDERS: Isla's 3 paid and Morven's 2 held in second; the
// lapsed, refunded and expired orders hold nothing.
const SAMPLE_TIERS: SalesTier[] = [
  { id: "format-004-early", name: "early", cap: 15, paid: 0, held: 0, left: 15 },
  { id: "format-004-second", name: "second", cap: 15, paid: 3, held: 2, left: 10 },
  { id: "format-004-general", name: "general", cap: 120, paid: 0, held: 0, left: 120 },
];

// Matches SAMPLE_ORDERS' one paid order, with the door set up and nobody at it yet.
const SAMPLE_MONEY: NightMoney = {
  tiers: [
    { name: "early", pricePence: 800, tickets: 0, pence: 0 },
    { name: "second", pricePence: 1000, tickets: 3, pence: 3000 },
    { name: "general", pricePence: 1200, tickets: 0, pence: 0 },
  ],
  door: { cash: { people: 0, pence: 0 }, card: { people: 0, pence: 0 } },
  onlinePence: 3000,
};

export type SalesTotalsData = {
  /** Tickets paid for, across tiers (an order of 3 is 3). */
  sold: number | null;
  /** Tickets still on sale online, across tiers. */
  left: number | null;
  /** Paid orders' totals. Refunded and unpaid orders don't count. */
  grossPence: number | null;
};

/** The page's headline numbers; each is null when what it's made from couldn't be read. */
export function salesTotals(
  tiers: SalesTier[] | null,
  orders: SalesOrder[] | null,
): SalesTotalsData {
  return {
    sold: tiers ? tiers.reduce((sum, t) => sum + t.paid, 0) : null,
    left: tiers ? tiers.reduce((sum, t) => sum + t.left, 0) : null,
    grossPence: orders
      ? orders.filter((o) => o.status === "paid").reduce((sum, o) => sum + o.amountPence, 0)
      : null,
  };
}

const NOTHING: NightRead = {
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

const NO_SOLD_DAYS: SoldDays = { days: [], marks: [], tickets: 0 };
const NOBODY_IN: CameIn = { slots: [], people: 0 };

/**
 * The night list and the chosen night's blocks for a request, after
 * verifying its Access identity. Nothing is read without a verified admin
 * identity or a DB. Each block is read on its own, so one failing still
 * shows the others. `requested` is the night asked for; one that has no
 * tiers falls back to the newest.
 */
export async function readSales(
  request: Request,
  env: SalesEnv | undefined,
  now: number,
  requested: string | undefined,
): Promise<NightRead> {
  const identity = await identifyAccessRequest(request, env);
  const db = env?.DB;
  if (!identity || !db) return NOTHING;
  // Every buyer's email is on this list: not for a door-only person.
  if (roleFor(identity.email, env?.ADMIN_EMAILS) !== "admin") return NOTHING;

  const ids = await orNull(() => readNightIds(db));
  const nights = toNightList(ids ?? [], new Date(now));
  const night = pickNight(nights, requested);
  if (!night) return NOTHING;

  const { id, date, isPast } = night;
  // A past night's sale days end on its own day, an open sale's today.
  const soldUntil = isPast && date ? Date.parse(`${date}T12:00:00Z`) : now;
  const earlierIds = earlierNights(nights, night).map((earlier) => earlier.id);
  const [went, tiers, money, soldDays, cameIn, repeat, orders] = await Promise.all([
    isPast ? orNull(() => readLastNight(db, id)) : null,
    orNull(async () => (await getActiveTier(db, id, now)).tiers),
    orNull(() => readMoney(db, id)),
    orNull(async () => toSoldDays(await readSoldTimes(db, id), soldUntil) ?? NO_SOLD_DAYS),
    isPast
      ? orNull(
          async () =>
            toCameIn(await readCameInTimes(db, id, date ? nightWindow(date) : null)) ?? NOBODY_IN,
        )
      : null,
    orNull(() => readRepeat(db, id, earlierIds)),
    orNull(() => listOrders(db, id)),
  ]);
  return { nights, night, went, tiers, money, soldDays, cameIn, repeat, orders };
}

/** The made-up nights: Form:at 004 with its sale open, the default, and a past Form:at 003. */
export function sampleSales(requested: string | undefined): SalesPageData {
  const nights = toNightList(["format-004", SAMPLE_PAST_NIGHT_ID], new Date(SAMPLE_NOW));
  const night = pickNight(nights, requested);
  const shared = { nights, night, now: SAMPLE_NOW, isSampleData: true };
  if (night?.id === SAMPLE_PAST_NIGHT_ID) {
    return {
      ...shared,
      went: SAMPLE_PAST_WENT,
      tiers: null,
      money: SAMPLE_PAST_MONEY,
      soldDays: SAMPLE_PAST_SOLD,
      cameIn: SAMPLE_PAST_CAME_IN,
      repeat: SAMPLE_PAST_REPEAT,
      orders: SAMPLE_PAST_ORDERS,
    };
  }
  return {
    ...shared,
    went: null,
    tiers: SAMPLE_TIERS,
    money: SAMPLE_MONEY,
    soldDays: { days: [{ day: "2026-11-14", tickets: 3 }], marks: [], tickets: 3 },
    cameIn: null,
    repeat: { kind: "counted", buyers: 1, repeated: 0 },
    orders: SAMPLE_ORDERS,
  };
}

export const fetchSalesPageData = createServerFn({ method: "GET" })
  .inputValidator(parseNightQuery)
  .handler(async ({ context, data }): Promise<SalesPageData> => {
    assertAdminRole(context);
    const cf = (context as unknown as Record<string, unknown>).cloudflare as
      | { env: SalesEnv; hasCloudflareEnv: boolean }
      | undefined;
    if (!cf?.hasCloudflareEnv) return sampleSales(data.night);
    const now = Date.now();
    return {
      ...(await readSales(getRequest(), cf.env, now, data.night)),
      now,
      isSampleData: false,
    };
  });
