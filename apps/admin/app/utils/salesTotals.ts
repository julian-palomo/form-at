// The sale's headline numbers. Pure, so a component can import it without
// pulling in the server-only reads of data/sales.ts.
import type { SalesOrder, SalesTier } from "~/data/sales";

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
