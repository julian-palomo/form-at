// What the door list's server code and its component both need to agree on.
// Kept apart from data/door.ts so the component doesn't import server code.
import type { PaidOrder } from "@form-at/data/tickets";

/** The key the door list gives a row: its ticket, or its order while it has none. */
export function doorRowKey(order: PaidOrder): string {
  return order.ticketId ?? order.orderId;
}

/** The shortest text the server accepts for a search by email. */
export const MIN_EMAIL_QUERY = 3;
