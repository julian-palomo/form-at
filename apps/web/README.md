# apps/web

The public site and audio player — [formatglasgow.com](https://formatglasgow.com).
A PWA: installable, and a saved set plays with no signal.

Framework is TanStack Start v1 on the Cloudflare Workers runtime. The engineering
narrative — why IndexedDB over Cache Storage, why the service worker is
hand-written, why the catalogue is both a D1 table and a committed snapshot —
lives in the [root README](../../README.md) and isn't repeated here.

```bash
pnpm dev:web      # :5173
pnpm test:web     # unit (Vitest, jsdom; real-SQLite tests under node)
pnpm -C apps/web test:e2e
pnpm -C apps/web test:e2e:listens   # a set played in the browser, its listen read from a real SQLite database
```

**Service-worker behaviour only exists in a production build.** The dev server
never registers one, because Vite's dev transform emits no `sw.js`. For anything
touching install, offline, offline audio or Range seeking:

```bash
pnpm build:web && pnpm start:web   # :4173, real service worker
```

## Layout

| Path | |
|---|---|
| `app/routes/` | file-based routes; `api/` holds pure endpoints (no component). `api/figures.ts` gives the public figures that `/sets` and a set's page read again every 10 seconds (`hooks/useFigures.ts`), one read shared by everyone at the same Cloudflare location (`utils/sharedRead.ts`) |
| `app/components/` | app-coupled components — anything tied to Zustand, the router, or this app's asset-URL scheme. Generic presentational pieces live in `packages/ui` |
| `app/hooks/` | `useAudioPlayer` owns all playback logic; `Player.tsx` is layout only |
| `app/store/` | Zustand slices, composed in `index.ts` |
| `app/data/` | catalogue, DJs, events, offline-audio IDB access, ticket-sales server functions (`tickets.ts`) and the ticket email (`ticketEmail.ts`) |
| `app/sw.ts` | the service worker, built by `buildServiceWorker` in `vite.config.ts` |
| `schema.sql` | D1 schema for the whole project, including tables only `apps/admin` and `apps/rum-archiver` read. **Never apply it with `--file`** — it holds non-idempotent `ALTER`s |

## Ticket sales

The buy block on an event page (`components/TicketBlock.tsx`) lets the buyer
pick 1 to 10 tickets (up to what's left in the tier on sale) and starts a
Stripe Checkout; Stripe returns the buyer to `/tickets/success`, and
`/api/stripe-webhook` is the only place an order becomes paid. Sales are on
only where the Pages environment has the D1 binding and the first three of
these secrets, so test keys belong in the Preview environment and Production
shows no block until live keys are set there. `main` only deploys to
Production; the manual **Deploy web preview** workflow
(`.github/workflows/preview.yml`) deploys any branch to the `staging` branch
alias, which runs in Preview:

| Secret | |
|---|---|
| `STRIPE_SECRET_KEY` | creates Checkout Sessions |
| `STRIPE_WEBHOOK_SECRET` | verifies the webhook's `Stripe-Signature` |
| `TICKET_SIGNING_SECRET` | HMACs buyer IPs for the hold limit and signs ticket tokens; at least 32 characters, never rotated while tickets are valid, and the same value on `form-at-admin`, whose scanner verifies the tokens |
| `RESEND_API_KEY` | sends the ticket emails (`data/ticketEmail.ts`). Without it sales work and every send is recorded as failed in `ticket_email_sends` |

The Stripe webhook endpoint listens for `checkout.session.completed` and
`checkout.session.expired`; when it creates an order's tickets it emails the
buyer one `/tickets/<token>` link per ticket, from
`Form:at <tickets@formatglasgow.com>` (SPF and DKIM for the domain are set
in Cloudflare DNS), ending in the collective's signature: the wordmark
(`public/email/wordmark.png`, read from production whatever deployment
sends), "Form:at — Glasgow", the site and the Instagram. The sending address
holds no mailbox, so the email's reply-to is the collective's Gmail address
(`TICKET_EMAIL_REPLY_TO`). That page (`routes/tickets/$token.tsx`) verifies the
token, draws the QR (`components/tickets/TicketQr.tsx`, `uqr`, lazy) inside
the gold ticket frame (`components/tickets/TicketCard.tsx`; a tap on the QR
fills the screen with it, white edge to edge, for the scanner in a dark
club) and stores the ticket in `store/ticketsSlice.ts`; its Open Graph tags name the
event and its banner and nothing from the ticket, so the link previews well
when sent on. `/tickets`, the fifth tab of the nav
(`routes/tickets/index.tsx`), lists the device's tickets from the store alone,
so it works offline. A ticket whose night has ended (`hasEnded`) loses its QR
and moves into a `past nights` fold at the bottom
(`components/tickets/PastNights.tsx`). With no ticket for a night still to
come, the top of the page shows where the next night's sale stands, which the
tab asks the server once it opens (`hooks/useNextNightSale.ts`): no night
announced, "go on sale soon", or the event page's buy block (`TicketBlock`,
handed that answer) while the sale is open or sold out. The "recover my tickets" form shows only while that sale is
open or sold out, or while the device holds a ticket for a night still to
come. Each card's `send to a friend` opens the share modal
with the ticket's link, and once the share or copy completes the stored
ticket is marked sent on this device only (`sentAt`): the card dims, the QR
is covered, and `keep it` undoes it. `sw.ts` leaves
every `/tickets/…` navigation to the network; the bare `/tickets` is cached
like any other page, and its HTML carries no tickets. The first time a device
sees an order paid, `/tickets/success` plays the confetti
(`components/tickets/Celebration.tsx`, lazy, CSS keyframes in
`styles/global.css`, hidden under reduce-motion) and remembers the checkout
session in the store's `celebratedOrders`, so it never replays. Seat counting and the
reasons behind all of this: [`docs/adr/`](../../docs/adr/).

Sub-directory docs: [`scripts/`](scripts/README.md) for every build and ops
script, [`tests/`](tests/README.md) for test conventions,
[`images-source/`](images-source/README.md) for the image pipeline.

## Tagged links

To see where arrivals come from, share links with a tag: add `?ref=<tag>` to
any page's address, or `&ref=<tag>` when it already has a `?`.

```
https://formatglasgow.com/?ref=ig-bio
https://formatglasgow.com/sets/set-003-iona-violet?ref=wa-community
```

A tag is letters, digits, `-` and `_`, up to 32 characters, stored in
lowercase; any other value is ignored. One tag per place a link is posted
keeps the answers readable. The official tags, each with the place it is
for, are one list: `REF_TAGS` in `packages/data/src/refTags.ts`. Use a tag
from it, and add a new place there first.

The list marks who puts each tag on a link. The ones marked `hand` are put on
the link by whoever posts it (`ig-bio`, `wa-community`, `qr-poster`, ...). The
ones marked `app` are added by the code that builds the link, through
`withRef` (defined in `packages/data/src/refTags.ts`), and nobody types them:

| Tag | Added to |
|---|---|
| `share-copy`, `share-apps`, `share-wa`, `share-tg` | The link each button of the share modal hands over, for a set, a DJ and an event (`shareUrl` in `app/utils/shareTarget.ts`) |
| `dj-story` | The DJ page link copied for a DJ Story's link sticker |
| `story` | The set link copied for a Story video's link sticker |
| `email` | The site link in the ticket email's signature |
| `calendar` | The event link inside a downloaded calendar file |
| `push` | The link a push opens, when it leads to the site; a push sent with no link opens the home page, tagged (added by admin, `apps/admin/app/utils/pushUrl.ts`) |

A link that already has a `ref` keeps it. A ticket's own link is never
tagged.

Nobody has to type a tag: admin's `links` page builds the tagged link for a
page and a place, and its QR code for print (`apps/admin/app/routes/links.tsx`).

Each new arrival writes one row to `visit_sources` (see `schema.sql`),
except a direct arrival in the installed app. A row holds the tag, the host
of the site that linked here, which part of the site it landed on, and the
hour it arrived. No cookie and no id for the person or
device. A reload, the back button and moving around inside the site write
nothing.

An arrival with no tag and no linking site is a **direct arrival**: both are
empty in its row. A typed address, a bookmark, a printed QR code without a
tag and an app that hides where the link was all look the same, so the group
is a ceiling for any one of them, never a count; the landing narrows it (a QR
code that points at the site's address lands on `home`). Opening the
installed app with no tag and no linking site writes no row; it is counted
as `app_launch` instead. A tagged or linked arrival in the app is still
recorded. Two more things can land in the group. Not checked against a real
payment: whether the return from Stripe Checkout carries a referrer; if it
doesn't, each return is a direct arrival that lands on `tickets`. And a
ticket's page sends no referrer, so a full page load that starts from one
looks direct too.
Code: `app/utils/visitSource.ts`, `app/components/VisitSourceTracker.tsx`,
`app/routes/api/visit-source.ts`.

## Storing listens, actions and arrivals

`POST /api/collect` (`app/routes/api/collect.ts`) stores what a phone sends so
that a copy changes nothing. The player reports each listen to it and, beside
that, still sends its segments to `/api/signal` as before: the figures are read
from those until the two counts have been compared. Actions and arrivals still
go only to `/api/event` and `/api/visit-source`.

On the device (`app/player/`, `app/data/outbox.ts`):

- `listenClock.ts` measures a listen as audio that played: how far the position
  moved, never more than the time that passed, nothing for a pause, a stall or
  a seek.
- `openListens.ts` says which listen a set belongs to (`localStorage`,
  `open-listens-v1`): the one it had when it last played within 5 minutes, also
  after the app was closed, or a new one. Two pages playing the same set at
  once get one each. The segments sent to `/api/signal` carry the same id.
- `listenTracker.ts` follows the audio element and writes a report from 3
  seconds listened, every 10 seconds of playing and on each stop. Nothing in it
  can throw into the player.
- `outbox.ts` keeps each listen's newest report in IndexedDB (`outbox-v1`)
  until the server names it as stored or refused, the server refuses the request that holds it alone, or it has been
  kept 30 days.
  It is sent after the first
  write, every 30 seconds of playing, on each stop, when the page is hidden, on
  opening the app and when the connection returns; and by the service worker's
  Background Sync where the browser has it.
- In dev mode the player writes and sends no report. An app killed with no event loses up to
  the last 10 seconds listened.

On the server:

- A request holds up to 50 messages. A listen's message is a report with the
  listen's id and its total so far; its row in `listens` keeps the largest. An
  action and an arrival carry the body their older endpoint takes, with an id
  that makes a second copy ignored.
- The answer names each message: `stored`, `refused` (never will be) or
  `failed` (not this time, keep it). 503 when all of it failed, 400 when the
  body isn't a request.
- A listen of a set the server doesn't know is stored. Up to 20,000 new listens
  a UTC day, 1,000 of them of unknown sets; over that a new listen is `failed`.
- What is refused, held back or fails is counted in `intake_problems`, and the
  admin's Overview says how many times storing went wrong (not what the app's
  rules leave out, `not_kept`).
- The three older endpoints answer 204 for stored or refused for good, and 503
  when they couldn't store: no database, or a read or a write that failed. A
  first try sent with `sendBeacon` never sees that answer. Only `/api/signal`
  has a queue: its replay sees the 503 and keeps its entry.

The shapes and limits are in `packages/data/src/intake.ts`; why it works this
way is in
[`docs/adr/2026-12-24-a-report-says-the-total.md`](../../docs/adr/2026-12-24-a-report-says-the-total.md).

## Things that break quietly

These have each cost a debugging session; the full list is in
[`AGENTS.md`](../../AGENTS.md) §1, and the reasoning for each in the
[`.claude/rules/`](../../.claude/rules/) file it names.

- **Never add `self.skipWaiting()` to `app/sw.ts`.** It prunes the previous
  build's chunks while old clients are still running them, so the next lazy
  route-load 404s.
- **Never rebuild the `Request` in the SW's audio route.** It silently drops the
  `Range` header, so seeks re-download from byte 0. No unit test can catch it —
  Node's undici doesn't implement the guard that causes it.
- **Never remove the `@source` directive** from `app/styles/global.css`, or
  Tailwind strips every class used only inside `packages/ui`.
