import type { PaidOrder } from "@form-at/data/tickets";
import { BracketLabel, Button, cn } from "@form-at/ui";
import { type ReactNode, Suspense, lazy, useEffect, useState } from "react";
import type { DoorNight } from "~/data/door";
import type { DoorSummary } from "~/data/door-sales";
import type { CheckInResponseBody } from "~/routes/api/tickets/check-in";
import type { AccessRole } from "~/utils/accessRole";
import { MIN_EMAIL_QUERY, doorRowKey } from "~/utils/doorRows";
import { fmtClock } from "~/utils/fmt";
import { fmtDay } from "~/utils/overviewSentences";
import { BlockButton } from "./BlockButton";
import { DoorSales } from "./DoorSales";

// A genuine `import()`, so the QR decoder downloads only when `scan` is
// pressed, never with the list itself.
const DoorScanner = lazy(() => import("./DoorScanner"));

// The door: the night it is for, the door sales counter, a search over name and email with every
// paid ticket (an order of 3 is three rows, "1 of 3"…) and one tap to let a
// ticket in, then refresh and the CSV. The `scan` button is fixed to the
// bottom edge and opens the QR scanner over the page. Built for a phone in a dark basement: large tap targets, large
// text, nothing to scroll sideways. The list is loaded once on the server;
// search runs here over that list, so it keeps working between refreshes.
//
// A door-only person's list has no emails in it: their rows show the name
// alone, there is no CSV and no price change, and a search by email asks the
// server (`searchEmails`) which rows match, on top of the name search here.

interface DoorListProps {
  /** null when the list couldn't be read: counts show `—`, never `0`. */
  orders: PaidOrder[] | null;
  /** The night the door works on; null when the calendar has none. */
  night: DoorNight | null;
  /** The door sales numbers; `no_price` while the night has no door price;
   *  null when they couldn't be read. */
  door: DoorSummary | "no_price" | null;
  /** How many people the venue holds; null when the night's event gives none. */
  capacity: number | null;
  onRefresh: () => Promise<void>;
  /** Who is looking; `door` hides emails, the CSV and the price change. */
  viewerRole?: AccessRole;
  /** The keys of the rows whose email contains the text, asked of the server.
   *  Only used for `door`, whose list carries no emails. */
  searchEmails?: (query: string) => Promise<string[]>;
}

/** How long typing must pause before the server is asked. */
const EMAIL_SEARCH_DELAY_MS = 250;

/** What a tap on this device found out about a ticket since the list loaded. */
type RowOutcome =
  | { kind: "checked_in"; checkedInAt: number }
  | { kind: "already_used"; checkedInAt: number; checkedInBy: string | null }
  | { kind: "other_night"; eventTitle: string }
  | { kind: "error"; message: string };

const searchClass =
  "w-full bg-black border border-grey/30 px-3 py-3 text-white font-mono text-base focus:border-gold outline-none";

function matchesDoorSearch(order: PaidOrder, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === "") return true;
  return (
    (order.name?.toLowerCase().includes(q) ?? false) ||
    (order.email?.toLowerCase().includes(q) ?? false)
  );
}

function outcomeOf(body: CheckInResponseBody): RowOutcome {
  switch (body.status) {
    case "checked_in":
      return { kind: "checked_in", checkedInAt: body.checkedInAt };
    case "already_used":
      return { kind: "already_used", checkedInAt: body.checkedInAt, checkedInBy: body.checkedInBy };
    case "other_night":
      return { kind: "other_night", eventTitle: body.eventTitle };
    default: {
      const unhandled: never = body;
      throw new Error(String(unhandled));
    }
  }
}

function errorFor(status: number): string {
  if (status === 401) return "not authorized: reload the page";
  if (status === 404) return "not valid: no paid ticket with this id";
  return "check-in failed: try again";
}

export function DoorList({
  night,
  orders,
  door,
  capacity,
  onRefresh,
  viewerRole = "admin",
  searchEmails,
}: DoorListProps) {
  const isDoorOnly = viewerRole === "door";
  const [query, setQuery] = useState("");
  // The rows the server matched by email, with the text they answer: matches
  // for an earlier text are ignored once the box says something else.
  const [emailMatch, setEmailMatch] = useState<{ query: string; keys: string[] } | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, RowOutcome>>({});
  const [busyTicketId, setBusyTicketId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false);

  const checkedInAtOf = (order: PaidOrder): number | null => {
    if (order.checkedInAt != null) return order.checkedInAt;
    const outcome = order.ticketId ? outcomes[order.ticketId] : undefined;
    if (outcome?.kind === "checked_in" || outcome?.kind === "already_used") {
      return outcome.checkedInAt;
    }
    return null;
  };

  // One row per ticket. A paid order whose tickets are missing is one row
  // standing for all its seats, so it counts its whole quantity.
  const paid = orders ? orders.reduce((n, o) => n + (o.ticketId ? 1 : o.quantity), 0) : null;
  const checkedIn = orders ? orders.filter((o) => checkedInAtOf(o) != null).length : null;
  const remaining = paid != null && checkedIn != null ? paid - checkedIn : null;
  const trimmedQuery = query.trim();
  const emailKeys = emailMatch?.query === trimmedQuery ? emailMatch.keys : [];
  const visible =
    orders?.filter((o) => matchesDoorSearch(o, query) || emailKeys.includes(doorRowKey(o))) ?? [];

  // Syncs with the server: the email half of a door-only person's search.
  // Waits for a pause in typing, and drops an answer that arrives after the
  // text has changed.
  useEffect(() => {
    if (!isDoorOnly || !searchEmails || trimmedQuery.length < MIN_EMAIL_QUERY) return;
    let stale = false;
    const timer = setTimeout(() => {
      searchEmails(trimmedQuery)
        .then((keys) => {
          if (!stale) setEmailMatch({ query: trimmedQuery, keys });
        })
        // No signal or an expired session: the name search above still works.
        .catch(() => {});
    }, EMAIL_SEARCH_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [isDoorOnly, searchEmails, trimmedQuery]);

  // A scan lands on the same row a tap would, so the list and its counts agree.
  const handleScan = (ticketId: string, body: CheckInResponseBody) => {
    setOutcomes((prev) => ({ ...prev, [ticketId]: outcomeOf(body) }));
  };

  const handleCheckIn = async (ticketId: string) => {
    setBusyTicketId(ticketId);
    let outcome: RowOutcome;
    try {
      const response = await fetch("/api/tickets/check-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId }),
      });
      const body =
        response.status === 200 || response.status === 409
          ? ((await response.json()) as CheckInResponseBody | { error: string })
          : null;
      if (body && "status" in body) {
        outcome = outcomeOf(body);
      } else if (body) {
        // A 409 with no ticket in it: the calendar has no night for the door.
        outcome = { kind: "error", message: "no night to run the door for" };
      } else {
        outcome = { kind: "error", message: errorFor(response.status) };
      }
    } catch {
      // A thrown fetch is both what no signal looks like and what an expired
      // Access session looks like (see SendPushForm), so the message covers both.
      outcome = { kind: "error", message: "check-in failed: check your signal or reload" };
    }
    setOutcomes((prev) => ({ ...prev, [ticketId]: outcome }));
    setBusyTicketId(null);
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  if (!night) {
    return <p className="t-body text-grey">no night to run the door for</p>;
  }

  return (
    <div className="space-y-5 pb-24">
      <p className="t-body text-white">
        {night.title} · {fmtDay(night.date)}
      </p>
      <DoorSales
        door={door}
        capacity={capacity}
        onlinePaid={paid}
        onlineIn={checkedIn}
        canEditPrice={!isDoorOnly}
      />

      <dl className="grid grid-cols-2 gap-2 border-t border-grey/10 pt-5 text-center">
        {(
          [
            ["paid online", paid],
            ["to come", remaining],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="border border-grey/30 py-2">
            <dt className="text-xs text-grey tracking-widest">{label}</dt>
            <dd className="font-display text-2xl text-white">{value ?? "—"}</dd>
          </div>
        ))}
      </dl>

      {orders == null ? (
        <p className="t-body sm:t-body-md text-grey">
          Couldn't load the door list. Reload the page; if it still fails, use the printed CSV.
        </p>
      ) : (
        <>
          <div>
            <label htmlFor="door-search" className="block text-xs text-grey tracking-widest mb-1">
              {isDoorOnly ? "search name or full email" : "search name or email"}
            </label>
            <input
              id="door-search"
              type="search"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={searchClass}
            />
          </div>

          {visible.length === 0 ? (
            <p className="t-body text-grey">
              {orders.length === 0 ? "No paid orders yet." : "No one matches that search."}
            </p>
          ) : (
            <ul className="divide-y divide-grey/10 border-y border-grey/10">
              {visible.map((order) => (
                <DoorRow
                  key={order.ticketId ?? order.orderId}
                  order={order}
                  checkedInAt={checkedInAtOf(order)}
                  outcome={order.ticketId ? outcomes[order.ticketId] : undefined}
                  busy={order.ticketId != null && busyTicketId === order.ticketId}
                  showEmail={!isDoorOnly}
                  onCheckIn={handleCheckIn}
                />
              ))}
            </ul>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-grey/10 pt-4">
        <Button
          variant="secondary"
          onClick={handleRefresh}
          disabled={refreshing}
          className={cn("min-h-12 text-base", refreshing && "opacity-40 cursor-not-allowed")}
        >
          {refreshing ? "refreshing" : "refresh"}
        </Button>
        {!isDoorOnly && (
          <a
            href="/api/tickets/door-csv"
            download
            className="flex min-h-12 items-center text-base text-grey hover:text-white tracking-widest"
          >
            <BracketLabel>download csv</BracketLabel>
          </a>
        )}
      </div>

      {/* The scanner covers the page while it is open, and the button that
          opens and closes it stays fixed to the bottom edge, under the
          thumb. The page's bottom padding keeps the last row clear of it.
          Both stay inside the page column: right of the shell's sidebar
          (`--admin-side`) and above its bottom bar (`--admin-bar`), which
          already clears the safe area, so the strip's own padding for it
          drops to `--door-strip-pad`. With no shell variable set they sit
          at the viewport's edges. `mb-0` undoes the parent's `space-y`
          margin, which would lift the overlay's bottom edge 20px and let
          the bottom bar show under it. */}
      {scanning && (
        <div className="fixed inset-y-0 right-0 left-[var(--admin-side,0px)] z-40 mb-0 overflow-y-auto bg-black p-4 pb-[calc(7rem+var(--admin-bar,0px))]">
          <div className="mx-auto max-w-2xl">
            <Suspense fallback={<p className="t-body text-grey">loading the scanner…</p>}>
              <DoorScanner onCheckIn={handleScan} />
            </Suspense>
          </div>
        </div>
      )}
      <div className="fixed right-0 left-[var(--admin-side,0px)] bottom-[var(--admin-bar,0px)] z-50 border-t border-grey/30 bg-black px-4 pt-3 pb-[var(--door-strip-pad,max(0.75rem,env(safe-area-inset-bottom)))]">
        <div className="mx-auto max-w-2xl">
          <BlockButton
            tone="outline"
            onClick={() => setScanning((open) => !open)}
            aria-expanded={scanning}
            className="min-h-16 text-2xl"
          >
            {scanning ? "close scanner" : "scan"}
          </BlockButton>
        </div>
      </div>
    </div>
  );
}

function DoorRow({
  order,
  checkedInAt,
  outcome,
  busy,
  showEmail,
  onCheckIn,
}: {
  order: PaidOrder;
  checkedInAt: number | null;
  outcome: RowOutcome | undefined;
  busy: boolean;
  showEmail: boolean;
  onCheckIn: (ticketId: string) => void;
}) {
  const { ticketId } = order;

  let status: ReactNode;
  if (outcome?.kind === "other_night") {
    status = (
      <p className="shrink-0 text-right text-base text-red-400">
        another night
        <span className="block text-sm">ticket for {outcome.eventTitle}</span>
      </p>
    );
  } else if (outcome?.kind === "already_used") {
    status = (
      <p className="text-base text-red-400">
        already used at {fmtClock(outcome.checkedInAt)}
        {showEmail && outcome.checkedInBy && (
          <span className="block text-xs">by {outcome.checkedInBy}</span>
        )}
      </p>
    );
  } else if (checkedInAt != null) {
    status = <p className="text-base text-gold">in at {fmtClock(checkedInAt)}</p>;
  } else if (ticketId == null) {
    status = <p className="text-xs text-grey">no ticket yet</p>;
  } else {
    status = (
      <BlockButton
        tone="outline"
        onClick={() => onCheckIn(ticketId)}
        disabled={busy}
        className="min-h-12 text-base"
      >
        {busy ? "checking" : "check in"}
      </BlockButton>
    );
  }

  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className={cn("text-lg", order.name ? "text-white" : "text-grey italic")}>
          {order.name ?? "no name"}
        </p>
        {showEmail && <p className="text-sm text-grey break-all">{order.email ?? "no email"}</p>}
        <p className="text-xs text-grey/70 tracking-widest">
          {order.tierName}
          {order.quantity > 1 &&
            (order.seq != null
              ? ` · ${order.seq + 1} of ${order.quantity}`
              : ` · ${order.quantity} tickets`)}
        </p>
      </div>
      <div className="shrink-0 text-right">
        {status}
        {outcome?.kind === "error" && (
          <p className="mt-1 max-w-40 text-xs text-red-400">{outcome.message}</p>
        )}
      </div>
    </li>
  );
}
