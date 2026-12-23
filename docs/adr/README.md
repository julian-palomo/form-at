# Architecture decision records

This folder keeps a short record of every decision that shapes the project
from here on: what we chose, what else we looked at, and what the choice costs
us. Open an old codebase and the question is always "why is it like this?";
these files are the answer, written down at the time.

Decisions taken before this folder existed live in `docs/PWA_PROGRESS.md`, whose
dated entries stay as they are. New decisions go here.

## How it works

- **One file per decision**, named with the date first and a short slug, for
  example `2026-11-10-stripe-checkout-and-signed-qr.md`. Sorting by name sorts
  by date.
- **Use [`template.md`](template.md)**: context, decision, alternatives
  considered, consequences.
- **Records are history.** Once a decision is accepted, its file isn't
  rewritten. If we change our minds, a new ADR explains the new decision and
  the old one gets a single line at the top: `Superseded by <new file>`, or
  `Partly superseded by <new file>: <what changed>` when the new ADR replaces
  only part of it.
- **Short is fine.** A good ADR is a page, not an essay.
- **Write it before the code when the decision is expensive to undo** (a
  payment provider, a token format, a table layout); otherwise in the same PR
  as the change.

## Decisions so far

| Date | Decision |
|---|---|
| 2026-11-08 | [Sell tickets with Stripe Checkout, counted capacity and a signed ticket token](2026-11-08-stripe-checkout-and-signed-ticket-token.md) |
| 2026-11-08 | [Several tickets per order, one ticket row per seat](2026-11-08-several-tickets-per-order.md) |
| 2026-11-08 | [Tickets live on the device and in emailed links, with no buyer accounts](2026-11-08-tickets-on-the-device-and-emailed-links.md) |
| 2026-12-15 | [Every plan is reviewed by a second agent](2026-12-15-every-plan-is-reviewed.md) |
| 2026-12-15 | [The cloud review applies fixes only when they close it](2026-12-15-fixes-after-a-review.md) |
| 2026-12-15 | [The door-only role is everyone who isn't on the admin list](2026-12-15-door-only-role-by-admin-allowlist.md) |
| 2026-12-15 | [Every diff is reviewed before its PR opens](2026-12-15-every-diff-is-reviewed.md) |
| 2026-12-16 | [Admin has its own look](2026-12-16-admin-has-its-own-look.md) |
| 2026-12-16 | [Motion durations come from budgets, live in tokens, and nothing loops forever](2026-12-16-motion-budgets.md) |
| 2026-12-16 | [The web answers a tap at once and keeps expressive motion for rare moments](2026-12-16-motion-feedback.md) |
| 2026-12-17 | [A past ticket keeps no QR on the tickets tab](2026-12-17-past-tickets-lose-their-qr.md) |
| 2026-12-17 | [Interface sounds are on by default behind a kill switch, with no toggle, and never with a set](2026-12-17-interface-sounds.md) |
| 2026-12-23 | [A listen counts from 20 seconds, whenever it was stored](2026-12-23-a-listen-counts-from-20-seconds.md) |
| 2026-12-24 | [A phone reports a listen's total, and the server keeps the largest](2026-12-24-a-report-says-the-total.md) |
