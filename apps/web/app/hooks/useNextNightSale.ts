import { type Event, getNextEvent } from "@form-at/data/events";
import { useEffect, useState } from "react";
import { type TicketAvailability, fetchTicketAvailability } from "~/data/tickets";

// Where the next night's ticket sale stands, asked once after hydration the
// way the event page's buy block asks it (a POST server function, so no cache
// ever holds the answer). `open` covers both on sale and sold out: the
// answer's `active` tells them apart, and `TicketBlock` draws either.
// No answer, offline included, reads as `soon`.

export type NextNightSale =
  | { status: "none" }
  | { status: "loading"; event: Event }
  | { status: "soon"; event: Event }
  | { status: "open"; event: Event; availability: TicketAvailability };

export function useNextNightSale(): NextNightSale {
  const [event] = useState(() => getNextEvent(new Date()));
  const [availability, setAvailability] = useState<TicketAvailability | null | undefined>(
    undefined,
  );

  useEffect(() => {
    if (!event) return;
    let cancelled = false;
    fetchTicketAvailability({ data: event.id })
      .then((result) => {
        if (!cancelled) setAvailability(result);
      })
      .catch(() => {
        if (!cancelled) setAvailability(null);
      });
    return () => {
      cancelled = true;
    };
  }, [event]);

  if (!event) return { status: "none" };
  if (availability === undefined) return { status: "loading", event };
  if (availability === null) return { status: "soon", event };
  return { status: "open", event, availability };
}
