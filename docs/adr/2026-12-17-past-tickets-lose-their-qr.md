# A past ticket keeps no QR on the tickets tab

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

`/tickets` drew every stored ticket's QR
([2026-11-08-tickets-on-the-device-and-emailed-links.md](2026-11-08-tickets-on-the-device-and-emailed-links.md)).
After 004, the tab still showed that night's tickets with their QR codes, as if
they could still be used. The "go on sale soon" line only showed on a device
with no ticket at all, so a buyer of 004 never saw where the next sale stood.
A night ends at noon UTC on the day after its date (`hasEnded`), and that rule
already decides what is past everywhere else on the site.

## Decision

A stored ticket whose night has ended is a **past ticket**. The tickets tab
draws it without its QR, inside a `past nights` fold that is shut on every
visit, as a keepsake. The ticket stays in the device's store. The emailed
`/tickets/<token>` link still shows the QR, and the door still rejects a
ticket for another night.

## Alternatives considered

- **Delete past tickets from the device.** That frees nothing that matters,
  and the owner wanted to keep them as a keepsake.
- **Keep the QR, dimmed.** A QR on screen can still be held up to a scanner by
  mistake, and next to a live ticket it is confusing.
- **A framed card per past night**: rendered at 375 and 412 px and turned
  down by the owner. The fold lists nights with no frame instead.

## Consequences

- The tab's top line now depends on the device holding a ticket for a night
  *still to come*, not on holding any ticket at all.
- What is past is read once, when the page opens. A tab left open over noon
  keeps the night's QR until the next visit.
