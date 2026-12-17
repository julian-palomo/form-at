// Ticket sales queries, shared by apps/web (checkout and the Stripe webhook)
// and apps/admin (the door list and the sales list). Tables and their reasoning: the ticket block
// at the end of apps/web/schema.sql. Decision record:
// docs/adr/2026-11-08-stripe-checkout-and-signed-ticket-token.md.
//
// Two rules hold every function here together. Keep both:
// - Capacity is counted from `ticket_orders`, never cached in a counter. A
//   seat is held by an order that is `paid`, or `pending` and not yet past
//   `expires_at` (SEAT_HELD below). An order holds `quantity` seats, so seats
//   are a SUM(quantity), never a COUNT(*) of orders.
// - Every state change is one conditional statement (`WHERE status =
//   'pending'`, `WHERE checked_in_at IS NULL`) whose `meta.changes` says
//   whether it happened. Never split one into a read followed by a write:
//   two requests can both pass the read, which is how overselling and
//   double counting happen.

/** SQL condition for "this order holds its seats". Binds one parameter: now (unix ms). */
const SEAT_HELD = "(status = 'paid' OR (status = 'pending' AND expires_at > ?))";

/**
 * Most tickets one order can hold. It bounds how many seats one abandoned
 * checkout keeps out of sale until its hold lapses.
 */
export const MAX_TICKETS_PER_ORDER = 10;

export type TicketTier = {
  id: string;
  eventId: string;
  name: string;
  pricePence: number;
  cap: number;
  sortOrder: number;
  /** Tickets paid for in this tier. */
  paid: number;
  /** Tickets in unpaid orders still holding their seats (checkout open). */
  held: number;
  /** Seats nobody holds: cap − paid − held, never below 0. */
  left: number;
};

export type ActiveTier = {
  /** The first tier by sort order with a free seat; null when every tier is full. */
  active: TicketTier | null;
  /** Every tier of the event, in selling order, with its counts. */
  tiers: TicketTier[];
};

type TierRow = {
  id: string;
  event_id: string;
  name: string;
  price_pence: number;
  cap: number;
  sort_order: number;
  paid: number;
  held: number;
};

export async function getActiveTier(
  db: D1Database,
  eventId: string,
  now: number,
): Promise<ActiveTier> {
  const { results } = await db
    .prepare(
      `SELECT t.id, t.event_id, t.name, t.price_pence, t.cap, t.sort_order,
         (SELECT COALESCE(SUM(o.quantity), 0) FROM ticket_orders o
            WHERE o.tier_id = t.id AND o.status = 'paid') AS paid,
         (SELECT COALESCE(SUM(o.quantity), 0) FROM ticket_orders o
            WHERE o.tier_id = t.id AND o.status = 'pending' AND o.expires_at > ?) AS held
       FROM ticket_tiers t
       WHERE t.event_id = ?
       ORDER BY t.sort_order`,
    )
    .bind(now, eventId)
    .all<TierRow>();

  const tiers = results.map(
    (r): TicketTier => ({
      id: r.id,
      eventId: r.event_id,
      name: r.name,
      pricePence: r.price_pence,
      cap: r.cap,
      sortOrder: r.sort_order,
      paid: r.paid,
      held: r.held,
      left: Math.max(0, r.cap - r.paid - r.held),
    }),
  );
  return { active: tiers.find((t) => t.left > 0) ?? null, tiers };
}

/**
 * The hold cap: unpaid seats one connection may hold at once, summed over its
 * pending orders. Seats, not orders, so a venue's shared wifi lets ten people
 * pay at the same time, while one connection still can't hold more than ten
 * seats of a 15-seat tier.
 */
export const MAX_LIVE_HELD_SEATS_PER_IP = 10;

/** Unpaid seats this connection still holds. Only for telling the buyer why a reservation was refused. */
export async function countLiveHeldSeatsForIp(
  db: D1Database,
  ipHash: string,
  now: number,
): Promise<number> {
  const row = await db
    .prepare(
      "SELECT COALESCE(SUM(quantity), 0) AS n FROM ticket_orders WHERE ip_hash = ? AND status = 'pending' AND expires_at > ?",
    )
    .bind(ipHash, now)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/**
 * The Checkout Session of an order that still holds seats: pending, not yet
 * expired, with a session attached. Null for any other order, so a cancel
 * only ever expires a session that is still open.
 */
export async function findOpenSession(
  db: D1Database,
  orderId: string,
  now: number,
): Promise<string | null> {
  const row = await db
    .prepare(
      "SELECT stripe_session_id FROM ticket_orders WHERE id = ? AND status = 'pending' AND expires_at > ? AND stripe_session_id IS NOT NULL",
    )
    .bind(orderId, now)
    .first<{ stripe_session_id: string }>();
  return row?.stripe_session_id ?? null;
}

export type ReservedSeat = {
  orderId: string;
  tierId: string;
  eventId: string;
  quantity: number;
  /** The tier's price per ticket when the seats were reserved. */
  unitPence: number;
  /** unitPence × quantity, copied onto the order; charge exactly this. */
  amountPence: number;
};

/**
 * Holds `quantity` seats in `tierId` by creating one `pending` order, if the
 * tier has that many free seats. The only way a pending order is created.
 *
 * `expiresAt` is when the hold lapses if nobody pays: set it a few minutes
 * after the Stripe Checkout Session's own `expires_at`, so the seat is never
 * handed on while its first buyer can still pay.
 *
 * `ipHash` identifies the buyer's connection without storing the IP (the
 * caller HMACs it). The unpaid seats one hash holds are capped at
 * MAX_LIVE_HELD_SEATS_PER_IP, because each abandoned checkout keeps its seats
 * for its whole hold. Use `countLiveHeldSeatsForIp` to tell that refusal apart
 * from a full tier.
 *
 * Returns null when the tier has fewer than `quantity` free seats, doesn't
 * exist, the hash is at its cap, or `quantity` is outside
 * 1..MAX_TICKETS_PER_ORDER. One INSERT … SELECT whose WHERE sums the tier's
 * held seats and the hash's held seats, so two requests can't both take the
 * last seats or the last seats the cap allows.
 */
export async function reserveSeat(
  db: D1Database,
  input: {
    tierId: string;
    orderId: string;
    quantity: number;
    ipHash: string;
    now: number;
    expiresAt: number;
  },
): Promise<ReservedSeat | null> {
  const { quantity } = input;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_TICKETS_PER_ORDER) {
    return null;
  }
  const result = await db
    .prepare(
      `INSERT INTO ticket_orders
         (id, event_id, tier_id, quantity, amount_pence, status, created_at, expires_at, ip_hash)
       SELECT ?, t.event_id, t.id, ?, t.price_pence * ?, 'pending', ?, ?, ?
       FROM ticket_tiers t
       WHERE t.id = ?
         AND (SELECT COALESCE(SUM(quantity), 0) FROM ticket_orders
              WHERE tier_id = t.id AND ${SEAT_HELD}) + ? <= t.cap
         AND (SELECT COALESCE(SUM(quantity), 0) FROM ticket_orders
              WHERE ip_hash = ? AND status = 'pending' AND expires_at > ?) + ? <= ${MAX_LIVE_HELD_SEATS_PER_IP}`,
    )
    .bind(
      input.orderId,
      quantity,
      quantity,
      input.now,
      input.expiresAt,
      input.ipHash,
      input.tierId,
      input.now,
      quantity,
      input.ipHash,
      input.now,
      quantity,
    )
    .run();
  if (result.meta.changes !== 1) return null;

  const order = await db
    .prepare("SELECT event_id, amount_pence FROM ticket_orders WHERE id = ?")
    .bind(input.orderId)
    .first<{ event_id: string; amount_pence: number }>();
  if (!order) return null;
  return {
    orderId: input.orderId,
    tierId: input.tierId,
    eventId: order.event_id,
    quantity,
    unitPence: order.amount_pence / quantity,
    amountPence: order.amount_pence,
  };
}

/**
 * Records the Checkout Session created for a reserved order. The session is
 * created after the seat is held, so its id arrives second. Returns false if
 * the order isn't pending or already has a session.
 */
export async function attachStripeSession(
  db: D1Database,
  orderId: string,
  stripeSessionId: string,
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE ticket_orders SET stripe_session_id = ?
       WHERE id = ? AND status = 'pending' AND stripe_session_id IS NULL`,
    )
    .bind(stripeSessionId, orderId)
    .run();
  return result.meta.changes === 1;
}

/**
 * Marks the order paid and creates its tickets, one per seat (`seq` 0 to
 * quantity − 1), for the verified `checkout.session.completed` webhook only.
 * Never mark an order paid anywhere else.
 *
 * Every statement runs in one batch (one transaction): the UPDATE, then one
 * ticket INSERT per possible seat, each of which only matches while its `seq`
 * is below the order's quantity. The inserts select orders that are `paid`,
 * not just the one this call changed, so a retry repairs an order left paid
 * with tickets missing; `UNIQUE (order_id, seq)` means it can never create a
 * second ticket for the same seat.
 *
 * Returns the ids of the tickets this call created, in seat order: empty when
 * they all existed already (a webhook delivered twice) or the session is
 * unknown.
 */
export async function confirmOrder(
  db: D1Database,
  input: { stripeSessionId: string; email: string | null; name: string | null; paidAt: number },
): Promise<string[]> {
  const ticketIds = Array.from({ length: MAX_TICKETS_PER_ORDER }, () => crypto.randomUUID());
  const [, ...inserts] = await db.batch([
    db
      .prepare(
        `UPDATE ticket_orders SET status = 'paid', email = ?, name = ?, paid_at = ?
         WHERE stripe_session_id = ? AND status = 'pending'`,
      )
      .bind(input.email, input.name, input.paidAt, input.stripeSessionId),
    ...ticketIds.map((ticketId, seq) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO tickets (id, order_id, seq)
           SELECT ?, id, ? FROM ticket_orders
           WHERE stripe_session_id = ? AND status = 'paid' AND quantity > ?`,
        )
        .bind(ticketId, seq, input.stripeSessionId, seq),
    ),
  ]);
  return ticketIds.filter((_, seq) => inserts[seq]?.meta.changes === 1);
}

/**
 * Gives back the seat of an order whose Checkout Session was never created
 * (Stripe refused or was unreachable). Only matches a pending order with no
 * session, so it can't cancel a checkout the buyer can still pay.
 */
export async function releaseUnstartedOrder(db: D1Database, orderId: string): Promise<boolean> {
  const result = await db
    .prepare(
      "UPDATE ticket_orders SET status = 'expired' WHERE id = ? AND status = 'pending' AND stripe_session_id IS NULL",
    )
    .bind(orderId)
    .run();
  return result.meta.changes === 1;
}

/**
 * Marks a pending order expired, for the `checkout.session.expired` webhook.
 * Returns false when the order isn't pending (already paid, already expired,
 * or unknown), so a repeated webhook changes nothing.
 */
export async function expireOrder(db: D1Database, stripeSessionId: string): Promise<boolean> {
  const result = await db
    .prepare(
      "UPDATE ticket_orders SET status = 'expired' WHERE stripe_session_id = ? AND status = 'pending'",
    )
    .bind(stripeSessionId)
    .run();
  return result.meta.changes === 1;
}

/**
 * - `checked_in`: this call let the ticket in.
 * - `already_used`: an earlier check-in did; the door shows when and who.
 * - `other_night`: a paid ticket for another night than the one asked; it
 *   stays unchecked, and `eventId` names its night.
 * - `not_valid`: no such ticket, or its order isn't paid (e.g. refunded).
 *
 * All but `not_valid` carry whose ticket it is, for the door's "IN · name (2 of 3)":
 * `seq` counts from 0 within the order.
 */
export type CheckInResult =
  | ({ status: "checked_in"; checkedInAt: number } & TicketHolder)
  | ({ status: "already_used"; checkedInAt: number; checkedInBy: string | null } & TicketHolder)
  | ({ status: "other_night"; eventId: string } & TicketHolder)
  | { status: "not_valid" };

type TicketHolder = { name: string | null; seq: number; quantity: number };

/**
 * Lets a ticket in once, on its own night only. The UPDATE only matches a
 * ticket of a paid order for `eventId` that hasn't been checked in, so two
 * door phones scanning the same QR at once can't both admit it. The admin route that calls this must call
 * `verifyAccessJwt` first.
 */
export async function checkIn(
  db: D1Database,
  input: { ticketId: string; eventId: string; by: string; now: number },
): Promise<CheckInResult> {
  const result = await db
    .prepare(
      `UPDATE tickets SET checked_in_at = ?, checked_in_by = ?
       WHERE id = ? AND checked_in_at IS NULL
         AND order_id IN (SELECT id FROM ticket_orders WHERE status = 'paid' AND event_id = ?)`,
    )
    .bind(input.now, input.by, input.ticketId, input.eventId)
    .run();

  const existing = await db
    .prepare(
      `SELECT k.checked_in_at, k.checked_in_by, k.seq, o.quantity, o.name, o.event_id FROM tickets k
       JOIN ticket_orders o ON o.id = k.order_id
       WHERE k.id = ? AND o.status = 'paid'`,
    )
    .bind(input.ticketId)
    .first<{
      checked_in_at: number | null;
      checked_in_by: string | null;
      seq: number;
      quantity: number;
      name: string | null;
      event_id: string;
    }>();
  if (existing == null) return { status: "not_valid" };
  const holder = { name: existing.name, seq: existing.seq, quantity: existing.quantity };
  if (existing.event_id !== input.eventId) {
    return { status: "other_night", eventId: existing.event_id, ...holder };
  }
  if (result.meta.changes === 1) return { status: "checked_in", checkedInAt: input.now, ...holder };
  if (existing.checked_in_at == null) return { status: "not_valid" };
  return {
    status: "already_used",
    checkedInAt: existing.checked_in_at,
    checkedInBy: existing.checked_in_by,
    ...holder,
  };
}

/** One ticket of a paid order: an order of 3 is three rows. */
export type PaidOrder = {
  orderId: string;
  ticketId: string | null;
  /** The ticket's place in its order, from 0; null for a paid order whose tickets are missing. */
  seq: number | null;
  /** Tickets in the order. */
  quantity: number;
  name: string | null;
  email: string | null;
  tierName: string;
  /** The whole order's total, not this ticket's share. */
  amountPence: number;
  paidAt: number | null;
  checkedInAt: number | null;
  checkedInBy: string | null;
};

type PaidOrderRow = {
  order_id: string;
  ticket_id: string | null;
  seq: number | null;
  quantity: number;
  name: string | null;
  email: string | null;
  tier_name: string;
  amount_pence: number;
  paid_at: number | null;
  checked_in_at: number | null;
  checked_in_by: string | null;
};

/**
 * Every ticket of every paid order of an event, by buyer name, then order,
 * then seat, for the door list and the sales list. A paid order with no
 * ticket rows still appears once, with `ticketId` and `seq` null.
 */
export async function listPaidOrders(db: D1Database, eventId: string): Promise<PaidOrder[]> {
  const { results } = await db
    .prepare(
      `SELECT o.id AS order_id, k.id AS ticket_id, k.seq, o.quantity, o.name, o.email,
         t.name AS tier_name, o.amount_pence, o.paid_at, k.checked_in_at, k.checked_in_by
       FROM ticket_orders o
       JOIN ticket_tiers t ON t.id = o.tier_id
       LEFT JOIN tickets k ON k.order_id = o.id
       WHERE o.event_id = ? AND o.status = 'paid'
       ORDER BY o.name COLLATE NOCASE, o.paid_at, o.id, k.seq`,
    )
    .bind(eventId)
    .all<PaidOrderRow>();

  return results.map((r) => ({
    orderId: r.order_id,
    ticketId: r.ticket_id,
    seq: r.seq,
    quantity: r.quantity,
    name: r.name,
    email: r.email,
    tierName: r.tier_name,
    amountPence: r.amount_pence,
    paidAt: r.paid_at,
    checkedInAt: r.checked_in_at,
    checkedInBy: r.checked_in_by,
  }));
}

/** One order of any status, for the admin sales list. One row per order, not per ticket. */
export type EventOrder = {
  orderId: string;
  name: string | null;
  email: string | null;
  tierName: string;
  /** Tickets in the order. */
  quantity: number;
  /** The order's total. */
  amountPence: number;
  status: "pending" | "paid" | "expired" | "refunded";
  createdAt: number;
  paidAt: number | null;
  /** When an unpaid order stops holding its seats. */
  expiresAt: number;
  /** How many of the order's tickets have been checked in. */
  ticketsIn: number;
};

type EventOrderRow = {
  order_id: string;
  name: string | null;
  email: string | null;
  tier_name: string;
  quantity: number;
  amount_pence: number;
  status: EventOrder["status"];
  created_at: number;
  paid_at: number | null;
  expires_at: number;
  tickets_in: number;
};

/** Every order of an event whatever its status, newest first, for the admin sales list. */
export async function listOrders(db: D1Database, eventId: string): Promise<EventOrder[]> {
  const { results } = await db
    .prepare(
      `SELECT o.id AS order_id, o.name, o.email, t.name AS tier_name, o.quantity,
         o.amount_pence, o.status, o.created_at, o.paid_at, o.expires_at,
         (SELECT COUNT(*) FROM tickets k
            WHERE k.order_id = o.id AND k.checked_in_at IS NOT NULL) AS tickets_in
       FROM ticket_orders o
       JOIN ticket_tiers t ON t.id = o.tier_id
       WHERE o.event_id = ?
       ORDER BY o.created_at DESC, o.id`,
    )
    .bind(eventId)
    .all<EventOrderRow>();

  return results.map((r) => ({
    orderId: r.order_id,
    name: r.name,
    email: r.email,
    tierName: r.tier_name,
    quantity: r.quantity,
    amountPence: r.amount_pence,
    status: r.status,
    createdAt: r.created_at,
    paidAt: r.paid_at,
    expiresAt: r.expires_at,
    ticketsIn: r.tickets_in,
  }));
}

export type OrderStatus = {
  orderId: string;
  status: "pending" | "paid" | "expired" | "refunded";
  eventId: string;
  tierName: string;
  quantity: number;
  /** The order's total. */
  amountPence: number;
  name: string | null;
  /** The buyer's email from Stripe; null until paid. Never sent to the buyer's page. */
  email: string | null;
};

/** One order by its Checkout Session id, for the page Stripe returns the buyer to and the webhook's email; null when unknown. */
export async function getOrderBySession(
  db: D1Database,
  stripeSessionId: string,
): Promise<OrderStatus | null> {
  const row = await db
    .prepare(
      `SELECT o.id, o.status, o.event_id, t.name AS tier_name, o.quantity, o.amount_pence, o.name, o.email
       FROM ticket_orders o JOIN ticket_tiers t ON t.id = o.tier_id
       WHERE o.stripe_session_id = ?`,
    )
    .bind(stripeSessionId)
    .first<{
      id: string;
      status: OrderStatus["status"];
      event_id: string;
      tier_name: string;
      quantity: number;
      amount_pence: number;
      name: string | null;
      email: string | null;
    }>();
  if (!row) return null;
  return {
    orderId: row.id,
    status: row.status,
    eventId: row.event_id,
    tierName: row.tier_name,
    quantity: row.quantity,
    amountPence: row.amount_pence,
    name: row.name,
    email: row.email,
  };
}

/** One seat of an order, as the buyer sees it. */
export type OrderTicket = { id: string; seq: number };

/** The tickets of one order in seat order: empty until the webhook has created them. */
export async function listOrderTickets(db: D1Database, orderId: string): Promise<OrderTicket[]> {
  const { results } = await db
    .prepare("SELECT id, seq FROM tickets WHERE order_id = ? ORDER BY seq")
    .bind(orderId)
    .all<OrderTicket>();
  return results;
}

/** A ticket with its order, for the page its QR link opens. */
export type TicketView = {
  ticketId: string;
  orderId: string;
  /** The ticket's place in its order, from 0. */
  seq: number;
  /** Tickets in the order. */
  quantity: number;
  eventId: string;
  tierName: string;
  name: string | null;
  checkedInAt: number | null;
};

/**
 * One ticket by id, only while its order is paid: a refunded order's ticket
 * is null here, the same as at the door.
 */
export async function getTicket(db: D1Database, ticketId: string): Promise<TicketView | null> {
  const row = await db
    .prepare(
      `SELECT k.id, k.order_id, k.seq, k.checked_in_at, o.quantity, o.event_id, o.name,
         t.name AS tier_name
       FROM tickets k
       JOIN ticket_orders o ON o.id = k.order_id
       JOIN ticket_tiers t ON t.id = o.tier_id
       WHERE k.id = ? AND o.status = 'paid'`,
    )
    .bind(ticketId)
    .first<{
      id: string;
      order_id: string;
      seq: number;
      checked_in_at: number | null;
      quantity: number;
      event_id: string;
      name: string | null;
      tier_name: string;
    }>();
  if (!row) return null;
  return {
    ticketId: row.id,
    orderId: row.order_id,
    seq: row.seq,
    quantity: row.quantity,
    eventId: row.event_id,
    tierName: row.tier_name,
    name: row.name,
    checkedInAt: row.checked_in_at,
  };
}

/** A paid order with its tickets, for sending the buyer their links again. */
export type PaidOrderWithTickets = {
  orderId: string;
  eventId: string;
  tierName: string;
  name: string | null;
  email: string;
  quantity: number;
  tickets: OrderTicket[];
};

/**
 * Every paid order whose buyer email matches, case-insensitively, oldest
 * first, each with its tickets in seat order. Stripe gives the email as the
 * buyer typed it, so the comparison lowercases both sides.
 */
export async function findPaidOrdersByEmail(
  db: D1Database,
  email: string,
): Promise<PaidOrderWithTickets[]> {
  const { results } = await db
    .prepare(
      `SELECT o.id AS order_id, o.event_id, t.name AS tier_name, o.name, o.email, o.quantity,
         k.id AS ticket_id, k.seq
       FROM ticket_orders o
       JOIN ticket_tiers t ON t.id = o.tier_id
       LEFT JOIN tickets k ON k.order_id = o.id
       WHERE o.status = 'paid' AND LOWER(o.email) = LOWER(?)
       ORDER BY o.paid_at, o.id, k.seq`,
    )
    .bind(email)
    .all<{
      order_id: string;
      event_id: string;
      tier_name: string;
      name: string | null;
      email: string;
      quantity: number;
      ticket_id: string | null;
      seq: number | null;
    }>();

  const orders: PaidOrderWithTickets[] = [];
  for (const r of results) {
    let order = orders.find((o) => o.orderId === r.order_id);
    if (!order) {
      order = {
        orderId: r.order_id,
        eventId: r.event_id,
        tierName: r.tier_name,
        name: r.name,
        email: r.email,
        quantity: r.quantity,
        tickets: [],
      };
      orders.push(order);
    }
    if (r.ticket_id && r.seq != null) order.tickets.push({ id: r.ticket_id, seq: r.seq });
  }
  return orders;
}

// ── Ticket emails ───────────────────────────────────────────────────────────
// `ticket_email_sends`: one row per email the site tried to send about an
// order, and one per "recover my tickets" request whether or not it matched.

export type TicketEmailKind = "purchase" | "recover";

/** Records an attempt to email a buyer. `orderId` is null for a recovery request that matched nothing. */
export async function recordTicketEmail(
  db: D1Database,
  input: {
    orderId: string | null;
    kind: TicketEmailKind;
    ipHash: string | null;
    sent: boolean;
    now: number;
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO ticket_email_sends (id, order_id, kind, ip_hash, sent, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      input.orderId,
      input.kind,
      input.ipHash,
      input.sent ? 1 : 0,
      input.now,
    )
    .run();
}

/** Recovery requests this connection has made since `since` (unix ms), matched or not. */
export async function countRecoverRequests(
  db: D1Database,
  ipHash: string,
  since: number,
): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM ticket_email_sends
       WHERE kind = 'recover' AND ip_hash = ? AND created_at >= ?`,
    )
    .bind(ipHash, since)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Whether an email about this order was accepted by the provider since `since` (unix ms). */
export async function wasOrderEmailedSince(
  db: D1Database,
  orderId: string,
  since: number,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS yes FROM ticket_email_sends
       WHERE order_id = ? AND sent = 1 AND created_at >= ? LIMIT 1`,
    )
    .bind(orderId, since)
    .first<{ yes: number }>();
  return row !== null;
}
