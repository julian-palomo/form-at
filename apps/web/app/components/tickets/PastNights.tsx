import { getEvent, getVenueName } from "@form-at/data/events";
import { Fold } from "@form-at/ui";
import { useState } from "react";
import type { StoredTicket } from "~/store/ticketsSlice";
import { fmtNightDate } from "~/utils/fmt";

// The tickets of nights that have ended, kept on the device as a keepsake:
// a toggle, `past nights (N)`, over a fold that is shut on every visit. Each
// night is its title, its date and venue, and a grey line per ticket, with a
// short gold rule between nights. There is no QR: a past ticket gets no one
// in, and it must never be shown at a door by mistake. That is also why
// `TicketQr` is not imported here.

type Night = { eventId: string; tickets: StoredTicket[] };

/** Groups past tickets by night, keeping the order they are given in. */
function byNight(tickets: StoredTicket[]): Night[] {
  const nights: Night[] = [];
  for (const ticket of tickets) {
    const night = nights.find((n) => n.eventId === ticket.eventId);
    if (night) night.tickets.push(ticket);
    else nights.push({ eventId: ticket.eventId, tickets: [ticket] });
  }
  return nights;
}

/** `tickets`: past tickets in `sortedTickets` order, earliest night first. */
export function PastNights({ tickets }: { tickets: StoredTicket[] }) {
  const [open, setOpen] = useState(false);
  // The latest night leads; each night's tickets keep their seat order.
  const nights = byNight(tickets).reverse();
  const arrow = open ? "▴" : "▾";

  return (
    <section className="mt-14 text-center">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="min-h-11 text-sm text-grey tracking-widest hover:text-white transition-colors cursor-pointer"
      >
        past nights ({nights.length}){" "}
        <span className="text-gold" aria-hidden="true">
          {arrow}
        </span>
      </button>
      <Fold open={open}>
        <ul className="pt-6">
          {nights.map((night, i) => (
            <li key={night.eventId}>
              {i > 0 && (
                <div aria-hidden="true" className="mx-auto my-7 w-10 border-t border-gold/50" />
              )}
              <PastNight night={night} />
            </li>
          ))}
        </ul>
      </Fold>
    </section>
  );
}

function PastNight({ night }: { night: Night }) {
  const event = getEvent(night.eventId);
  const title = event?.title ?? night.eventId;
  const dateLine = event ? `${fmtNightDate(event.date)} · ${getVenueName(event)}` : null;
  return (
    <>
      <p className="text-lg text-white tracking-widest">{title}</p>
      {dateLine && <p className="text-sm text-grey mt-1">{dateLine}</p>}
      <div className="mt-3 space-y-1 text-sm text-grey/70">
        {night.tickets.map((ticket) => (
          <p key={ticket.token}>
            {ticket.name ?? "ticket"} · {ticket.tierName}
          </p>
        ))}
      </div>
    </>
  );
}
