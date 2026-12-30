# apps/admin

The internal dashboard — `admin.formatglasgow.com`. Analytics the collective can
actually read, plus set upload, set restore, push sending, and for ticketed
nights the Nights page (how a night sold and went, and its orders) and the door, and a page that builds a tagged link and
its QR code for a place to post (`/links`).

A **separate** Cloudflare Pages project rather than a route inside the public
site. That's what makes the security model work: Cloudflare Access gates the
subdomain at the edge, so there is no login code in this app at all. A `/admin`
route inside the public site couldn't be gated without putting Access in front of
the whole site.

```bash
pnpm dev:admin     # :5174
pnpm test:admin
pnpm -C apps/admin test:e2e
pnpm -C apps/admin diagnose-visits   # why is the visits card empty?
```

No Cloudflare credentials needed locally — with no Cloudflare env (so no D1 binding) the
Overview renders `app/data/sample-overview.ts`, Music `app/data/sample-music.ts`, People `app/data/sample-people.ts` (and `app/data/sample-stats.ts` for its earlier charts) and Push `app/data/sample-push.ts`, each with a
`sample data` marker, so a wrong number can't be mistaken for a real one. `/door`
does the same with made-up buyers and door sales from `app/data/door.ts`, and
`/tickets` with two made-up nights: Form:at 004 with its sale open, from
`app/data/sales.ts`, and a past Form:at 003 from `app/data/sample-nights.ts`.

## Layout

| Path | |
|---|---|
| `app/routes/__root.tsx` | the shell around every page: a sidebar from `sm` up (`components/AdminNav.tsx`), and below it a top bar plus a bar fixed to the bottom edge with a `More` sheet (`components/PhoneNav.tsx`). Both draw the one list in `utils/sections.ts`: Overview (`/dashboard`), Music (`/sets`), Nights (`/tickets`), People (`/people`), Push (`/notifications`), Links, and Door set apart. The body sets `--admin-side` (the sidebar's width) and, for an admin below `sm`, `--admin-bar` (the bottom bar's height, safe area included); the door's `scan` strip reads both to stay clear of the shell |
| `app/routes/dashboard.tsx` | the Overview. First, what is happening now (`components/overview/LiveBlock.tsx`): the listens going on, and listens, time listened, arrivals and opens of the app today and since Monday (UTC). It reads again every 30 seconds while the page is visible and once on coming back (`useRefresh` in `packages/ui`); a source that fails keeps its last number and the block says it couldn't update. A line under the tiles says how many times storing through `/api/collect` went wrong in the last seven days, and nothing when it never did. `data/live.ts` reads it. Below, five questions (the last night, the latest that has ended from the calendar, is left out while none has), each answered with a sentence, a chart and a "How to read it" note (`components/overview/`). The period is fixed, the last four whole weeks (Monday to Sunday, UTC) against the four before (`utils/period.ts`); a switch draws the charts by week or by day. `data/overview.ts` reads it (visits from the RUM archive, through `readRumHistory`; arrivals from `visit_sources`, through `readVisitSources`), each block on its own: a block that fails is `null` and the page says it couldn't be read, never `0`. A week with days not read is drawn striped and left out of the comparison. "Where they come from" lists arrivals from `visit_sources` by tag, linking host or Direct (`utils/visitSources.ts`), over the last four weeks, or over what has been stored so far while no whole week has. Sentences and notes are in `utils/overviewSentences.ts` |
| `app/routes/sets.tsx` | Music (`components/music/`): six questions on the Overview's period, then the sets list and the upload form. How much is listened and the share played from a saved set; one row per set of the live catalogue (hours, listens, how far an average listen gets, saves); the countries of the listening; from which tap place shares and saves come (set card, set page or player; the one block that also counts the week in course, because `events.place` is stored only since 16 Dec; taps with no place are left out; no place named for a kind under 10 taps); on which days of the week and at which hours listens start, in Glasgow time over the period's eight weeks (`utils/listeningTimes.ts`, no day or hour named under 20 listens); and each set's leaving curve, drawn only from 20 listens with a known end. `data/music.ts` reads it, each block on its own (`null`, never `0`, when a read fails); the list and the form load even when all of it fails. Sentences and notes are in `utils/musicSentences.ts` |
| `app/routes/notifications.tsx` | Push: how many devices a push reaches (`components/push/DeviceReach.tsx`; "couldn't be read" when the count fails, never 0), then "Do pushes bring people back?" (`components/push/PushResults.tsx`), then the send form. For each of the ten most recent pushes: its push opens (arrivals tagged `push` in the 48 whole hours from the hour it was sent, or up to the hour of the next push that carries the tag) against the devices it reached, and the listens started after it against the same length of time before. A push whose link stores no such arrival says why instead of showing a number (`utils/pushWindow.ts`, `utils/pushSentences.ts`); `data/push-opens.ts` reads it, and with no D1 outside Cloudflare the page shows sample results and a sample device count (`SAMPLE_DEVICE_COUNT`); with a Cloudflare env and no D1 both are `null` |
| `app/routes/people.tsx` | People (`components/people/PeoplePage.tsx`): three questions on the Overview's period. Is the app being installed (visits, install offers, not-nows and installs of the last four weeks, as counts of times that are not steps of one path); do people who install turn on push (times asked, yes, not now, and the devices that get a push today against 28 days ago; a percentage only from 10 asks); do they come back (opens of the installed app, by week or by day). `data/people.ts` reads it, each block on its own (`null`, never `0`, when a read fails); sentences and notes are in `utils/peopleSentences.ts`. Below, behind a fold closed on load, the earlier dashboard's three tabs (usage, growth, sets) as they were (`components/people/EarlierCharts.tsx`, tab content in `components/*Tab.tsx`); their data loads with the page |
| `app/routes/door.tsx` | the door, built for a phone (below `sm` it sits in the bottom bar with Overview, Music and Nights), for the door night (`utils/doorNight.ts`: the soonest night that hasn't ended, else the latest; named at the top): inside against the venue's `capacity` from the event and room left (the count alone when the event gives none), `+1 cash` / `+1 card` / `−1` for people paying at the door, the door price (an admin's first price for a night creates it; until then `+1 cash`, `+1 card` and `−1` are off, with a line asking for the price) and the cash expected in the box; then the paid online tickets, search by name or email, one-tap check-in (a ticket of another night is refused, naming its night), a refresh button and a CSV download; a `scan` strip fixed above the phone's bottom bar (at the bottom edge when there is none), right of the sidebar, opens the QR scanner over the page (with a `barcode` column, the signed token, so RA Scan can import it as a fallback). Counter in `components/DoorSales.tsx` (queries in `data/door-sales.ts`), list and search in `components/DoorList.tsx`, the block tap buttons in `components/BlockButton.tsx`, the scanner in `components/DoorScanner.tsx` (lazy; camera and jsQR decoding in `utils/useQrCamera.ts`), the loader in `data/door.ts` |
| `app/routes/tickets.tsx` | Nights (`components/nights/`): one night at a time, picked from the nights that have tiers in D1 (`?night=<event id>`; the newest by default, and for an id with no tiers). A past night: who came in (tickets sold, scanned, paid at the door, never scanned); the money online per tier and at the door by cash and card, before fees; tickets paid for each day with a mark on the first day of each later tier; people let in each half hour, scans and door sales together, within the night's own hours (`nightWindow`); and how many buyers had bought for an earlier night, counted by email and shown only as numbers. A night to come shows its sale in place of who came in (each tier against its cap with what open checkouts hold) and has no half hours. No share or busiest moment is named under 20. Then every order newest first behind a fold closed on load (`components/OrdersList.tsx`; pending ones muted, "holding until HH:MM" or "lapsed"). All counts are tickets, not orders. The loader in `data/sales.ts` verifies the Access identity and reads each block on its own (`null`, never `0`, when a read fails) through `data/nights.ts`; days and half hours are counted on the server in Glasgow time (`utils/nightTimes.ts`), which night in `utils/nights.ts`, sentences and notes in `utils/nightSentences.ts` |
| `app/routes/links.tsx` | the tagged link for a page of the site and the place it will be posted, with a copy button and its QR code to download as SVG or PNG (`components/LinkBuilder.tsx`). Built from `REF_TAGS` and the catalogue in `packages/data` by `utils/taggedLink.ts`; no loader, nothing read from D1 and nothing stored. `uqr` draws the QR and stays in this route's chunk |
| `app/routes/api/` | the seven mutating endpoints — upload, presign, restore, send-push, `tickets/check-in` (by `ticketId` from a tap, or by the signed `token` from a scan, whose signature is checked before any D1 access), `tickets/door-sales` (`+1` and `−1`), `tickets/door-price` — and `tickets/door-csv` |
| `app/data/` | aggregate D1 queries, Cloudflare Analytics reads, the RUM archive reader |
| `app/utils/hostGuard.ts` | the `*.pages.dev` guard — see below |
| `app/utils/accessRole.ts` | who is an admin and who is door-only, and what a door-only person may reach — see below |
| `app/utils/verifyAccessJwt.ts` | server-side Access identity verification |

## Two security controls that look redundant and are not

**`hostGuard.ts` is the only thing keeping this off the public internet.**
Cloudflare Access can gate hostnames in a zone we own; it **cannot** gate
Cloudflare's own `*.pages.dev`. The same deployment answers at
`form-at-admin.pages.dev` and at every per-deployment preview URL. `server.ts`
returns a plain 404 for any host that isn't `admin.formatglasgow.com` (localhost
exempted for dev and e2e), before routing and before any D1 access. Deleting it
makes the dashboard public.

**Every mutating endpoint calls `verifyAccessJwt`.** Access gates *page loads* at
the edge, not individual endpoint calls, so each writer verifies the Access
identity server-side. All seven do. There is deliberately no dev-mode bypass, and
only the read-only aggregate queries may skip it. The door list's loader, its
CSV and the Nights page's loader aren't aggregates (every buyer's name and
email), so they verify it too, through `utils/accessIdentity.ts`.

## Admins and door-only people

Access lets a person in; `ADMIN_EMAILS` says whether they are one of the
collective. It is a Pages secret on `form-at-admin` (this repo is public), a
comma-separated list of emails:

```bash
npx wrangler pages secret put ADMIN_EMAILS --project-name form-at-admin
```

Anyone Access lets in who isn't on it is **door-only**. Missing or empty,
everyone is, the owner included: set it before deploying.

A door-only person reaches `/door` and nothing else:

- `app/server.ts` works out the role once per request (after the host guard)
  and answers them a plain 404 on any path outside `/door`,
  `/api/tickets/check-in`, `/api/tickets/door-sales` and the server
  functions; `/` sends them to `/door`. A request to the real host whose
  Access token is missing or doesn't verify is treated as door-only.
- A server function's URL doesn't say which one it is, so each one that isn't
  the door's starts with `assertAdminRole(context)`.
  `tests/unit/utils/serverFnGuard.test.ts` fails when a new one doesn't.
- Each endpoint only the collective uses (upload, presign, restore,
  send-push, the door price, the CSV) answers a door-only identity 404
  itself. The same test counts identity checks against admin checks in each
  file of `app/routes/api/`; it can't see a handler that checks neither.
- Their door list arrives with every email removed (`data/door.ts`'s
  `withoutEmails`). Typing a whole email in the search asks the server
  (`searchDoorEmails`), which answers with row keys, so the row shows by
  name. A piece of an email finds nothing.
- No CSV, no `change` on the door price, no "by <email>" on an already-used
  ticket, and a nav with `door` alone: one link in the sidebar or, on a
  phone, in the top bar, with no bottom bar.

To let someone work the door: add their email to the Access policy (one-time
PIN). To make someone an admin: that, and add them to `ADMIN_EMAILS`.
The reasoning is in `docs/adr/2026-12-15-door-only-role-by-admin-allowlist.md`.

Under `pnpm dev` there is no Cloudflare env and no Access token, so there is
no role and every page behaves as for an admin, with sample data.

## The CSP: one thing blocked on purpose, two allowed for the upload form

If the console shows `static.cloudflareinsights.com` blocked by CSP here,
that's intentional — and it isn't this app's own injection to go looking for,
because there isn't one. `apps/web/app/utils/rootHead.ts` injects the beacon
deliberately (see `@form-at/data/webAnalytics`'s header for why); `apps/admin`
never does. Cloudflare's zone-level automatic Web Analytics setup edge-injects
the same beacon into every hostname in the `formatglasgow.com` zone, admin
included, and `app/server.ts`'s `DOCUMENT_CSP` doesn't allowlist it — which is
the point: this dashboard's own visits would otherwise pollute the public
site's traffic numbers. The actual toggle for that edge injection lives in the
Cloudflare dashboard's Web Analytics settings, not in this repo.

`media-src 'self' blob:'` **is** required, though. `UploadSetForm`'s duration
read (`readAudioDuration`, `app/utils/validateUpload.ts`) loads the selected
file into an `<audio>` element via a `blob:` object URL, and without that
directive the load is silently blocked, `loadedmetadata` never fires, and
every upload reports a valid mp3 as unreadable — found against a real upload,
2026-08-18 (see `docs/TECH_DEBT.md` item 23a).

So is `connect-src`'s `https://*.r2.cloudflarestorage.com` allowance. Once the
duration read gets past `media-src`, `UploadSetForm`'s four PUTs go straight
from the browser to R2 against a presigned URL (`sets-presign.ts` →
`r2Sets.ts`) — without this, every PUT is silently blocked and the form shows
a generic "check your connection" that has nothing to do with the actual
cause. Found the same day, immediately after the `media-src` fix, by the same
real upload finally reaching this step (`docs/TECH_DEBT.md` item 23a again). A
wildcard, not the literal `<accountId>.r2.cloudflarestorage.com` host, because
the account id is only known at runtime via env, not at this module's load
time.

## Ticket signing secret

`TICKET_SIGNING_SECRET` on `form-at-admin` must hold the same value as on
`form-at-web`, which signs the tokens the tickets' QRs carry. Without it (or
with a different value) every scan answers "scanner not set up" or NOT VALID,
and the CSV's `barcode` column comes out empty; check-in by name keeps working.

## The house rule for numbers

A metric that failed to load is `null`, never `0`. `0` states "no traffic"; `null`
states "we couldn't read it", and rendering the first for the second is a wrong
fact rather than a missing one. The same rule is why `TrendChart` takes
`(number | null)[]` — an uncaptured day has to render as a gap, or an outage
draws as flat traffic. See `data/cf-analytics.ts` and `data/rum-history.ts` for
the per-metric reasoning.
