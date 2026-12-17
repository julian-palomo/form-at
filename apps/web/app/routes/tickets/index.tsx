import { getEvent, hasEnded } from "@form-at/data/events";
import { PageTitle } from "@form-at/ui";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageLayout } from "~/components/PageLayout";
import { TicketBlock } from "~/components/TicketBlock";
import { PastNights } from "~/components/tickets/PastNights";
import { RecoverTicketsForm } from "~/components/tickets/RecoverTicketsForm";
import { TicketCard } from "~/components/tickets/TicketCard";
import { type NextNightSale, useNextNightSale } from "~/hooks/useNextNightSale";
import { useStore, useStoreHydrated } from "~/store";
import { type StoredTicket, sortedTickets } from "~/store/ticketsSlice";
import { pageHead } from "~/utils/head";

// The tickets this device holds, drawn from the persisted store alone (no
// loader, no fetch), so they show in the basement with no signal. The SSR'd HTML has no
// tickets in it (they live in localStorage), so the copy the service worker
// caches of this page carries no personal data.
//
// A ticket whose night has ended (`hasEnded`, read once when the page opens)
// is a past ticket: it loses its QR and moves into the `past nights` fold at
// the bottom. With no ticket for a night still to come, the top of the page
// says where the next night's sale stands, and holds the buy block while the
// sale is open. The form that emails the links again shows only when there is
// something to recover: a sale that is open or sold out, or a ticket here for
// a night still to come.

export const Route = createFileRoute("/tickets/")({
  head: () =>
    pageHead({
      title: "Your tickets",
      description: "The Form:at tickets saved on this device.",
      path: "/tickets",
      noindex: true,
    }),
  component: TicketsPage,
});

function TicketsPage() {
  return (
    <PageLayout>
      <div className="flex-1">
        <PageTitle className="text-3xl sm:text-4xl font-display font-bold leading-tight">
          your tickets
        </PageTitle>
        <TicketsView />
      </div>
    </PageLayout>
  );
}

/** The page below its title. Exported for tests. */
export function TicketsView() {
  const hydrated = useStoreHydrated();
  const tickets = useStore((s) => s.tickets);
  const [now] = useState(() => new Date());
  const sale = useNextNightSale();
  if (!hydrated) return null;

  const list = sortedTickets(tickets, (eventId) => getEvent(eventId)?.date ?? "");
  const isPast = (ticket: StoredTicket) => {
    const event = getEvent(ticket.eventId);
    return event !== undefined && hasEnded(event, now);
  };
  const toCome = list.filter((ticket) => !isPast(ticket));
  // sortedTickets puts the soonest night first; the fold wants the latest.
  const past = list.filter(isPast).reverse();
  const showRecover = toCome.length > 0 || sale.status === "open";

  return (
    <>
      {toCome.length === 0 ? (
        <NextNight sale={sale} />
      ) : (
        <>
          <p className="text-sm sm:text-base text-grey leading-relaxed mb-8 text-center">
            show the qr at the door. each one is scanned once. they're saved on this device, so no
            signal is needed.
          </p>
          <ul className="space-y-12 mb-12">
            {toCome.map((ticket) => (
              <li key={ticket.token}>
                <TicketCard ticket={ticket} />
              </li>
            ))}
          </ul>
        </>
      )}
      {showRecover && <RecoverTicketsForm />}
      {past.length > 0 && <PastNights tickets={past} />}
    </>
  );
}

// The tab is always there, so between nights this is what a visitor finds.
// The line waits for the answer, so the copy never changes under the reader.
function NextNight({ sale }: { sale: NextNightSale }) {
  switch (sale.status) {
    case "loading":
      return <div className="mb-10" />;
    case "none":
      return (
        <p className="text-sm sm:text-base text-grey leading-relaxed mb-10 text-center">
          no tickets on sale right now. the next night will be announced soon.
        </p>
      );
    case "soon":
      return (
        <p className="text-sm sm:text-base text-grey leading-relaxed mb-10 text-center">
          tickets for {sale.event.shortName} go on sale soon. you'll find them here and on the event
          page.
        </p>
      );
    case "open":
      return (
        <TicketBlock
          eventId={sale.event.id}
          availability={sale.availability}
          title={`tickets for ${sale.event.shortName}`}
        />
      );
    default: {
      const unhandled: never = sale;
      throw new Error(String(unhandled));
    }
  }
}
