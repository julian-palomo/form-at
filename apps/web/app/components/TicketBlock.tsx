import { Button, PageTitle, cn, usePulseOnView } from "@form-at/ui";
import { useEffect, useState } from "react";
import {
  type StartCheckoutResult,
  type TicketAvailability,
  fetchTicketAvailability,
  startCheckout,
} from "~/data/tickets";
import { formatPence } from "~/utils/money";

// The buy block on an event page. Availability loads after hydration through
// a POST server function, so neither the SSR'd HTML nor the service worker's
// caches ever hold a price or a "sold out". Renders nothing while loading,
// when sales are off, and for events without tiers.
//
// One purchase takes 1 to `maxQuantity` tickets, all in the tier on sale.
//
// The tickets tab has already asked for the availability when it shows the
// block, so it passes the answer in and the block doesn't ask again. A later
// answer from a checkout (`sold_out`, `fewer_left`) replaces either one.

const MESSAGES: Record<Exclude<StartCheckoutResult["status"], "redirect">, string> = {
  sold_out: "sold out.",
  fewer_left: "fewer tickets are left at this price now. pick again.",
  too_many_holds:
    "too many checkouts are open on this connection right now. try again in a few minutes, or use mobile data.",
  unavailable: "ticket sales aren't open right now.",
  error: "something went wrong starting the checkout. try again.",
};

export function TicketBlock({
  eventId,
  availability: given,
  title = "tickets",
}: {
  eventId: string;
  /** The availability already fetched; left out, the block fetches it. */
  availability?: TicketAvailability | null;
  /** The heading; the event page's is `tickets`. */
  title?: string;
}) {
  const [latest, setAvailability] = useState<TicketAvailability | null | undefined>(undefined);
  const availability = latest !== undefined ? latest : (given ?? null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  // The buy button's two-cycle pulse reruns each time it comes into view.
  const buyView = usePulseOnView<HTMLButtonElement>();

  useEffect(() => {
    if (given !== undefined) return;
    let cancelled = false;
    fetchTicketAvailability({ data: eventId })
      .then((result) => {
        if (!cancelled) setAvailability(result);
      })
      // A failed load leaves the block hidden, the same as sales being off.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [eventId, given]);

  if (!availability) return null;
  const { active } = availability;
  // Clamped on every render, so a smaller maxQuantity after a reload or a
  // `fewer_left` answer never leaves the stepper above it.
  const count = active ? Math.min(Math.max(quantity, 1), active.maxQuantity) : 1;

  const buy = async () => {
    setBusy(true);
    setMessage(null);
    const result = await startCheckout({ data: { eventId, quantity: count } }).catch(
      (): StartCheckoutResult => ({ status: "error" }),
    );
    if (result.status === "redirect") {
      window.location.assign(result.url);
      return;
    }
    if (result.status === "sold_out") setAvailability({ ...availability, active: null });
    if (result.status === "fewer_left") setAvailability(result.availability);
    setMessage(MESSAGES[result.status]);
    setBusy(false);
  };

  return (
    <div className="mb-10">
      {/* The tier and its price sit on the heading's line, so the block is
          heading, stepper, button: three rows, not four. */}
      <div className="flex items-baseline justify-between gap-4 mb-6">
        <PageTitle className="mb-0">{title}</PageTitle>
        {active && (
          <p className="text-sm sm:text-base text-grey leading-relaxed">
            {active.name} · {formatPence(active.pricePence)}
          </p>
        )}
      </div>
      {active ? (
        <>
          {active.maxQuantity > 1 && (
            <div className="flex items-center justify-center gap-6 mb-4">
              <Button
                variant="secondary"
                aria-label="one ticket fewer"
                onClick={() => setQuantity(count - 1)}
                disabled={busy || count <= 1}
                className={cn("text-base", count <= 1 && "opacity-40 cursor-not-allowed")}
              >
                −
              </Button>
              <output
                aria-live="polite"
                className="font-display text-3xl text-white min-w-10 text-center"
              >
                {count}
              </output>
              <Button
                variant="secondary"
                aria-label="one ticket more"
                onClick={() => setQuantity(count + 1)}
                disabled={busy || count >= active.maxQuantity}
                className={cn(
                  "text-base",
                  count >= active.maxQuantity && "opacity-40 cursor-not-allowed",
                )}
              >
                +
              </Button>
            </div>
          )}
          {/* The page's main call to action: full width, like the home page's play button. */}
          <Button
            variant="primary"
            ref={buyView.ref}
            pulse={buyView.inView}
            onClick={buy}
            disabled={busy}
            className={cn("w-full sm:text-base", busy && "opacity-60 cursor-wait")}
          >
            <span className="text-gold">›</span>
            <span>
              {busy
                ? "opening checkout…"
                : `${count > 1 ? `buy ${count} tickets` : "buy ticket"} · ${formatPence(active.pricePence * count)}`}
            </span>
          </Button>
        </>
      ) : (
        <p className="text-sm sm:text-base text-grey leading-relaxed">sold out.</p>
      )}
      {message && active && (
        <output className="block text-sm text-grey leading-relaxed mt-4">{message}</output>
      )}
    </div>
  );
}
