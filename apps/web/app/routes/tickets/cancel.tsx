import { getEvent } from "@form-at/data/events";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { cancelCheckout } from "~/data/tickets";

// Where Stripe Checkout sends a buyer who leaves with its back arrow
// (`cancel_url=…/tickets/cancel?event=<eventId>&order=<orderId>`). The loader
// asks Stripe to expire the order's session, so its seats go back on sale
// now instead of when the hold lapses, then takes the buyer back to the
// event page whatever happened: paid, expired, unknown or failed. A missing
// or unknown event goes to the events list. Nothing renders here.

export const Route = createFileRoute("/tickets/cancel")({
  validateSearch: (search: Record<string, unknown>): { event?: string; order?: string } => ({
    ...(typeof search.event === "string" ? { event: search.event } : {}),
    ...(typeof search.order === "string" ? { order: search.order } : {}),
  }),
  loaderDeps: ({ search }) => ({ eventId: search.event, orderId: search.order }),
  loader: async ({ deps }) => {
    const { eventId, orderId } = deps;
    if (!eventId || !getEvent(eventId)) throw redirect({ to: "/events" });
    if (orderId) await cancelCheckout({ data: { eventId, orderId } }).catch(() => false);
    throw redirect({ to: "/events/$eventId", params: { eventId } });
  },
});
