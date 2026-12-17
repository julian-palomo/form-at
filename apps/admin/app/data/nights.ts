// Read side of the Nights page: one night's money, when its tickets sold,
// when people came in, and whether its buyers bought before. Read-only over
// the ticket and door tables. Each read stands on its own, so the page can
// show one as unavailable and still draw the rest.
import type { SoldRow } from "~/utils/nightTimes";

type MoneyTier = {
  name: string;
  pricePence: number;
  /** Tickets of paid orders in the tier. */
  tickets: number;
  /** What those orders paid, in pence. */
  pence: number;
};
type DoorTaking = { people: number; pence: number };
export type NightMoney = {
  /** Every tier of the night in sale order; a tier that sold nothing is zero. */
  tiers: MoneyTier[];
  /** Null for a night with no door price set up: it has no door numbers. */
  door: { cash: DoorTaking; card: DoorTaking } | null;
  /** What paid orders paid online, in pence. */
  onlinePence: number;
};

export type Repeat =
  /** No earlier night has a paid buyer to compare against. */
  | { kind: "first" }
  /** Buyers of this night, and how many of them bought for an earlier one. */
  | { kind: "counted"; buyers: number; repeated: number };

/** The nights that have tiers, which is every night tickets were set up for. */
export async function readNightIds(db: D1Database): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT DISTINCT event_id FROM ticket_tiers")
    .all<{ event_id: string }>();
  return results.map((row) => row.event_id);
}

export async function readMoney(db: D1Database, eventId: string): Promise<NightMoney> {
  const [tiers, doorPrice, door] = await Promise.all([
    db
      .prepare(
        `SELECT tt.name AS name, tt.price_pence AS price_pence,
                COALESCE(SUM(o.quantity), 0) AS tickets,
                COALESCE(SUM(o.amount_pence), 0) AS pence
         FROM ticket_tiers tt
         LEFT JOIN ticket_orders o ON o.tier_id = tt.id AND o.status = 'paid'
         WHERE tt.event_id = ?
         GROUP BY tt.id
         ORDER BY tt.sort_order`,
      )
      .bind(eventId)
      .all<{ name: string; price_pence: number; tickets: number; pence: number }>(),
    db
      .prepare("SELECT 1 AS found FROM door_settings WHERE event_id = ?")
      .bind(eventId)
      .first<{ found: number }>(),
    db
      .prepare(
        `SELECT method, COUNT(*) AS people, COALESCE(SUM(price_pence), 0) AS pence
         FROM door_sales
         WHERE event_id = ?
         GROUP BY method`,
      )
      .bind(eventId)
      .all<{ method: string; people: number; pence: number }>(),
  ]);
  const taking = (method: string): DoorTaking => {
    const row = door.results.find((found) => found.method === method);
    return { people: row?.people ?? 0, pence: row?.pence ?? 0 };
  };
  const rows = tiers.results.map((row) => ({
    name: row.name,
    pricePence: row.price_pence,
    tickets: row.tickets,
    pence: row.pence,
  }));
  return {
    tiers: rows,
    door: doorPrice ? { cash: taking("cash"), card: taking("card") } : null,
    onlinePence: rows.reduce((total, row) => total + row.pence, 0),
  };
}

/** One row per paid order: when it was paid, its tickets, and its tier's place and price. */
export async function readSoldTimes(db: D1Database, eventId: string): Promise<SoldRow[]> {
  const { results } = await db
    .prepare(
      `SELECT o.paid_at AS paid_at, o.quantity AS quantity,
              tt.sort_order AS sort_order, tt.price_pence AS price_pence
       FROM ticket_orders o
       JOIN ticket_tiers tt ON tt.id = o.tier_id
       WHERE o.event_id = ? AND o.status = 'paid' AND o.paid_at IS NOT NULL`,
    )
    .bind(eventId)
    .all<{ paid_at: number; quantity: number; sort_order: number; price_pence: number }>();
  return results.map((row) => ({
    paidAt: row.paid_at,
    quantity: row.quantity,
    sortOrder: row.sort_order,
    pricePence: row.price_pence,
  }));
}

/**
 * When each person came in: the scan of a paid order's ticket, or a door
 * sale. With a window, only times from `fromMs` up to, not including,
 * `toMs`.
 */
export async function readCameInTimes(
  db: D1Database,
  eventId: string,
  window: { fromMs: number; toMs: number } | null,
): Promise<number[]> {
  const { results } = await db
    .prepare(
      `SELECT t.checked_in_at AS at
       FROM tickets t
       JOIN ticket_orders o ON o.id = t.order_id
       WHERE o.event_id = ? AND o.status = 'paid' AND t.checked_in_at IS NOT NULL
       UNION ALL
       SELECT created_at AS at FROM door_sales WHERE event_id = ?`,
    )
    .bind(eventId, eventId)
    .all<{ at: number }>();
  const times = results.map((row) => row.at);
  if (!window) return times;
  return times.filter((at) => at >= window.fromMs && at < window.toMs);
}

/**
 * How many of a night's buyers bought for one of the earlier nights given.
 * A buyer is an email of a paid order, compared without case or outer
 * spaces. Only counts leave the database, never an email.
 */
export async function readRepeat(
  db: D1Database,
  eventId: string,
  earlierIds: readonly string[],
): Promise<Repeat> {
  if (earlierIds.length === 0) return { kind: "first" };
  const marks = earlierIds.map(() => "?").join(", ");
  const buyer = "LOWER(TRIM(email))";
  const paidWithEmail = "status = 'paid' AND email IS NOT NULL AND TRIM(email) <> ''";
  const row = await db
    .prepare(
      `WITH earlier AS (
         SELECT DISTINCT ${buyer} AS buyer FROM ticket_orders
         WHERE event_id IN (${marks}) AND ${paidWithEmail}
       ),
       mine AS (
         SELECT DISTINCT ${buyer} AS buyer FROM ticket_orders
         WHERE event_id = ? AND ${paidWithEmail}
       )
       SELECT (SELECT COUNT(*) FROM earlier) AS earlier_buyers,
              (SELECT COUNT(*) FROM mine) AS buyers,
              (SELECT COUNT(*) FROM mine WHERE buyer IN (SELECT buyer FROM earlier)) AS repeated`,
    )
    .bind(...earlierIds, eventId)
    .first<{ earlier_buyers: number; buyers: number; repeated: number }>();
  // A COUNT always answers one row; none means the read failed.
  if (!row) throw new Error("repeat buyers count returned no row");
  if (row.earlier_buyers === 0) return { kind: "first" };
  return { kind: "counted", buyers: row.buyers, repeated: row.repeated };
}
