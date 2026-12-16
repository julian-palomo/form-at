# Admin has its own look

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

The public site's look is a terminal: Space Mono everywhere, square edges,
bracket labels. Admin was built with the same rules
(`.claude/rules/design-system-and-styling.md` covers `apps/*/app`). The admin
redesign (#128) answers each of the owner's questions with a plain sentence, a
chart and a "how to read it" note, so admin now carries paragraphs of
explanation, and the owner said the dashboard doesn't need the public site's
style. The renders the owner approved use sans-serif sentences and softly
rounded panels.

## Decision

In `apps/admin`, sentences and nav labels may use `font-sans` with numbers in
`font-mono`, and panels and the marked nav item may use `rounded-card` (4px).
Colours and tokens stay the shared ones; the freeform radius scale stays
banned. The owner chose this over keeping the terminal look on 2026-12-16.

## Alternatives considered

- **All mono and square, as the public site.** No rule change, but long
  explanations in a monospaced face are harder to read, and the renders would
  have to be redone.
- **The renders exactly (8px corners, new greys).** Needs new tokens and a
  second radius; 4px and the existing colours with opacity are close enough
  that the owner's renders still read the same.

## Consequences

- Admin and the public site no longer look alike; a component moved from one
  to the other needs its look checked.
- `packages/ui` components keep the terminal look, so admin pages mix both
  until each page is redesigned. The shell (#176) is the first part with the
  new look.
