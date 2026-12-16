# Motion durations come from budgets, live in tokens, and nothing loops forever

Partly superseded by `2026-12-16-motion-feedback.md`: a tapped page change now has a 90 ms leave and a block rise in place of the plain 220 ms fade.

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

An audit of every animation in `apps/web/app` and `packages/ui/src` (issue
#173, part of #145) measured the web's motion against Nielsen Norman Group, IBM
Carbon, Material 3, Apple HIG and WCAG 2.2:

- A tap on a nav tab or a card took 1.1–1.4 s: `useRouteTransition` faded the
  page out over 500 ms, then the new page faded in over 0.6 s. A swipe took
  220 ms.
- The first visit faded the header and the home in over 5 s, and the bottom nav
  over 0.8 s. `docs/PWA_PROGRESS.md` records how the 5 s entrance came about
  (the install CTA entry, 2026-07-03).
- `border-pulse` looped forever on every play button, the primary `Button`, the
  CTA `Card` and the home's `play_latest`, three or more at once on /sets. The
  colon in a DJ's name blinked forever. WCAG 2.2.2 (level A) asks for a way to
  stop motion that starts by itself and lasts more than 5 s.
- The typewriter on the home manifesto is JavaScript, which the global
  `prefers-reduced-motion` rule in `tokens.css` doesn't reach.
- Each duration was a loose number in the file that used it.

## Decision

Every duration is a named value in `motion` in `packages/ui/src/tokens.ts`,
mirrored by the `--animate-*` tokens in `tokens.css` and checked by
`tokens.test.ts`:

- A page change takes the swipe's 220 ms, with no fade-out before the new page.
- The first visit shows everything within 0.6 s.
- The bottom nav takes 0.3 s; a modal opens in 250 ms.
- A card rises 12 px in 250 ms, 40 ms apart, and the last one starts within
  300 ms.
- The pulse runs 2 cycles and the blink 4, then both stop, each under 5 s.
- With reduced motion, the manifesto is there whole, never typed.

The product goal is that a tap shows the new page within 400 ms. The tests in
`apps/web/tests/e2e/motion.spec.ts` check only the motion, from inside the
page. The old page never fades out before the new heading mounts. The new
heading is fully opaque within 270 ms of mounting: the 220 ms fade plus three
frames at 60 Hz, because on desktop the set page's priority artwork decodes
synchronously before the first frame. Tap-to-heading is measured against a
production build in #179, which tightens the set-card budget to 250 ms if it
fixes that decode.

## Alternatives considered

- **Keep `play_latest` pulsing forever as the one exception.** Rejected: it
  would still need a pause control under WCAG 2.2.2, and that would be new UI.
- **Slide the new page in on a tap, like a swipe.** Rejected: the issue asks
  for the swipe's time, not its motion. New motion is #174's.
- **Test 400 ms from tap to heading in #173.** Rejected: under `vite dev` that
  time is mostly the route's loader and render, not motion. The loader also
  runs again despite its `staleTime`, which is #179.

## Consequences

- Changing a duration means changing `tokens.ts` and `tokens.css` together;
  the test fails otherwise.
- `useRouteTransition` is gone, and with it the 500 ms window in which a
  second navigation could leave a page at opacity 0.
- `Modal` and the primary `Button` are shared, so admin and the Story flows
  also open in 250 ms and pulse twice.
- A new looping animation needs a stop, or a way for the user to stop it.
