# The web answers a tap at once and keeps expressive motion for rare moments

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

After #173 made the web's existing motion quick (`2026-12-16-motion-budgets.md`),
a tap still got no feedback of its own on a phone: every response sat behind
`hover`. The owner picked the new motion from an interactive prototype (a
static copy of formatglasgow.com with the motion on top), in the project
thread on 2026-12-15 and 2026-12-16 (#174, part of #145).

Rejected there, not to re-propose:
- anything that pulses or moves with the music while a set plays;
- the gold scanline wipe;
- the wordmark's block-cursor and scanline variants.

## Decision

The new motion, every duration in `motion` (`packages/ui/src/tokens.ts`) and
each CSS one paired in `tokens.css`:

- **Press feedback** on touch and mouse (`usePress`). A bracket button's
  brackets close in by 3 px. Icon buttons and ▶ scale to 0.96; cards,
  `HomeCta` and the primary `Button` to 0.985. 80 ms in, 160 ms back with an
  overshoot. The scale is a Web Animation on `transform`, so it composes with
  the elements' own transitions. A press on a control inside a card never
  presses the card.
- **Nav cursor.** In the bottom nav, the active tab's `[ ]` glide to the
  tapped tab in 220 ms (`NavCursor`, drawn with `BracketCursor` from the
  design system).
- **Page change after a tap.** A copy of the old page fades out over 90 ms
  (`PageLeave`) while the new page mounts underneath. Its first five blocks
  rise 8 px with a fade, 240 ms each, 35 ms apart (`riseBlocks`). The new
  page is never held back for the old one. A swipe keeps its own slide and
  fade (`navOrigin`).
- **Play ripple.** One gold ring grows to 1.7× and fades over 400 ms from ▶
  (round) or `play_latest` (square), on the press that starts the music only.
- **Pulse on view.** The buy buttons (`get_tickets` on the home page and the
  event page's buy button) rerun their two-cycle `border-pulse` each time
  they come into view (`usePulseOnView`). Set cards' ▶ pulse on load only.
- **Wordmark entrance.** An old monitor switching on, with no scanlines: a
  line grows across the middle, then the wordmark opens out, 0.6 s. It's CSS
  in the server's HTML, so it runs on the first paint of each page load and
  never on in-app navigation.
- With `prefers-reduced-motion: reduce`, none of it runs. A press still sets
  `data-pressed`.

## Alternatives considered

- **The old page leaves before the new one comes.** Rejected: it adds 90 ms to
  every tap.
- **Rise and leave on a swipe too.** Rejected: the swipe already works, and
  #174 puts it out of scope.
- **Gate the wordmark entrance on `useFirstLoad` in JavaScript.** Rejected:
  the wordmark would show first and switch on only after hydration.
- **Press scale as a CSS transition.** Rejected: it fights the transitions
  and `hover:scale-110` that these elements already have.
- **Prove the buy pulse with Playwright on the event page.** Not possible
  under `vite dev`, where sales are off. Component tests on the real
  `TicketBlock` and `NightHome` prove it instead, and the owner checks it on
  the Cloudflare preview.

## Consequences

- The page change in `2026-12-16-motion-budgets.md` is partly superseded. A
  tapped page now has a 90 ms leave and a block rise in place of the plain
  220 ms fade. The heading's budget in `motion.spec.ts` follows its block's
  delay.
- A second copy of the old page is in the DOM for 90 ms. It's a `div`, never
  a second `<main>`, `aria-hidden` and `inert`, and carries no `id`,
  `data-testid` or `for`, so no locator or label finds two matches. A block
  pinned to the screen marks itself `data-pinned` (the sets page's filters)
  and is hidden in the copy (`visibility: hidden`, so nothing below it moves
  up), so two never show. No CSS animation runs inside the copy
  (`data-page-leave` in `global.css`), so its cards fade with it instead of
  replaying their entry.
- A block with an inline animation of its own (`HomeCta`'s pulse) doesn't
  rise: the rise would replace it.
- A list that changes under a search or a filter brings its cards in without
  the entry: `Card`'s `entry` is read once, at mount, so the sets page's
  cards rise in only with the page.
- A new tappable control needs `usePress` if it should answer a touch.
- `BracketLabel`'s brackets are `inline-block`, so they can move.
