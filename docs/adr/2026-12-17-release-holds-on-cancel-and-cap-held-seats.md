# Release a hold on cancel, and cap held seats per connection

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

An unpaid checkout holds its seats for the length of the Stripe session plus a
few minutes of slack (about 36 minutes), so that abandoned checkouts can't
oversell a tier. On top of that, one connection (the HMAC of its IP) could
hold at most three unpaid orders at once (`MAX_LIVE_HOLDS_PER_IP`).

At Form:at 004's door, people bought on the site over the venue's wifi, so
they all shared one IP. Three people inside Stripe at once, or three who left
it, filled the cap, and everyone else on that wifi was refused for up to 36
minutes. D1 shows one hash with 4 paid and 1 expired order that night, which
fits but doesn't prove it: refusals weren't recorded. About one checkout in
three of 004 was abandoned (16 expired, 29 paid).

Leaving Stripe Checkout with its back arrow sent the buyer to the event page
and did nothing else: the seats stayed held until the session lapsed. Stripe
can expire an open session on request (`POST /v1/checkout/sessions/{id}/expire`),
which sends `checkout.session.expired`, the event the webhook already handles.

## Decision

1. **Cancel releases the hold.** Stripe's cancel URL is
   `/tickets/cancel?event=<eventId>&order=<orderId>`. Its loader expires the
   order's session when the order is still pending (`findOpenSession`,
   `expireCheckoutSession`), then sends the buyer to the event page whatever
   happened. The webhook's existing `expireOrder` is what frees the seats; no
   new state change in D1.
2. **The hold cap counts seats, not orders.** One connection may hold at most
   10 unpaid seats at once (`MAX_LIVE_HELD_SEATS_PER_IP`), summed over its
   pending orders, still inside `reserveSeat`'s one INSERT … SELECT. Ten people
   on one wifi can be inside Stripe at the same time; one connection can still
   take only 10 of a 15-seat tier.
3. **Each refusal is recorded** as one `events` row,
   `checkout_refused_holds`, with no IP and no hash, so the next door shows
   whether the cap still turns people away.

## Alternatives considered

- **Ten orders per connection.** One constant to change, but up to 100 seats
  from one connection: it no longer protects a 15-seat tier.
- **No cap, now that cancel releases holds.** A buyer who closes the tab or
  uses the browser's own back button never reaches the cancel URL, so one
  connection could hold a whole tier for 36 minutes.
- **A shorter hold.** Stripe's minimum session is 30 minutes, and the hold
  must outlive the session so a late payment still finds its seat.

## Consequences

- An abandoned checkout that leaves through Stripe's back arrow frees its
  seats within seconds; one that closes the tab still waits for the lapse.
- A venue's shared wifi is limited to 10 unpaid seats at a time, not 3 orders.
  A door with more than ten people in Stripe at once would still see the
  refusal, now worded as a shared connection with mobile data as the way out.
- The cancel page depends on the webhook receiving `checkout.session.expired`
  for an expired-on-request session, which needs one test on staging and one
  on production after the merge.
- The pending success page now asks D1 again every 3 seconds, at most 10
  times, so a buyer rarely needs `check again`.
