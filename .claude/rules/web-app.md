---
paths:
  - "apps/web/app/server.ts"
  - "apps/web/app/router.tsx"
  - "apps/web/app/routes/**"
  - "apps/web/app/store/**"
  - "apps/web/app/hooks/**"
  - "apps/web/app/utils/rootHead.ts"
  - "apps/web/app/utils/appContext.ts"
  - "apps/web/app/utils/visitSource.ts"
  - "apps/web/app/components/VisitSourceTracker.tsx"
  - "apps/web/app/components/SwipeNavigator.tsx"
  - "apps/web/app/components/PageLeave.tsx"
  - "apps/web/app/components/NavCursor.tsx"
  - "apps/web/app/utils/navOrigin.ts"
  - "apps/web/app/utils/riseBlocks.ts"
  - "apps/web/app/components/UiSounds.tsx"
  - "apps/web/app/utils/uiSounds.ts"
  - "apps/web/app/utils/soundGate.ts"
  - "apps/web/app/utils/uiSoundsFlag.ts"
  - "apps/web/app/components/player/**"
  - "apps/web/public/_headers"
  - "apps/admin/app/server.ts"
---

# The web app: server entry, player, navigation, store

## Never delete `apps/web/app/server.ts` or `apps/admin/app/server.ts`

These custom entries handle Cloudflare's `fetch(request, env, ctx)` convention
and forward `env.DB` as `context.cloudflare.env`. **Without them D1 is
unreachable from every piece of server-side code** — both `server.handlers`
routes and `createServerFn` handlers. They look like boilerplate a framework
should own. It doesn't.

## Map

| Area | Edit here | Why it's built this way |
|---|---|---|
| Audio player | `apps/web/app/hooks/useAudioPlayer.ts` (all playback logic; `Player.tsx` is layout only) | Sets must play on locked screens — Media Session API. Persistent bar in `__root.tsx` survives route changes. |
| Web/app divide | `apps/web/app/utils/appContext.ts` — the `?ctx=app` marker | README → *"Browser tabs never read the offline library"*. A product invariant, not an accident: don't make tabs read IDB. |
| Navigation | `apps/web/app/components/SwipeNavigator.tsx` — wraps `<Outlet />`, swipes across `ROUTES = ["/", "/events", "/sets", "/djs", "/tickets"]`, the five tabs of `NavLinks.tsx` in the same order (every `/tickets/…` page is the last tab); a page outside them (a 404) takes no swipes and shows no dots. Its wrapper clips sideways with `overflow-x: clip` where the browser has it (`hidden` otherwise): **never plain `hidden`**, which makes a scroll container and stops `position: sticky` inside a page, such as the sets page's pinned filters. A row that scrolls sideways marks itself `data-no-tab-swipe`, and a drag that starts in it changes no tab | Outgoing page animates via a `cloneNode` snapshot + direct DOM writes; the gold dot indicator likewise. Deliberately not React re-renders. A tap's page change is separate: `PageLeave` fades a copy of the old page (a `div`, never a second `<main>`; stripped of `id`, `data-testid` and `for`, `aria-hidden`, `inert`; anything marked `data-pinned`, such as the sets page's filters, hidden so two never show; `data-page-leave` stops every CSS animation inside it, in `global.css`) and `riseBlocks` raises the new one's blocks; `utils/navOrigin.ts` tells the two apart, so a swipe keeps its own slide. The bottom nav's `[ ]` glide via `NavCursor`. |
| Home page | `apps/web/app/routes/index.tsx`, `hooks/useHomeNight.ts`, `components/home/` | Two layouts. The night layout (the night's `homeArt`, one line, one button to the event page) shows while `getNextEvent` returns a night and either its tickets are on sale (`fetchTicketAvailability`, a POST after hydration, never cached) or this device holds one; otherwise the manifesto and the play button. Neither renders while the answer is pending, so the manifesto is never typed and then replaced. |
| Interface sounds | `apps/web/app/components/UiSounds.tsx`, `utils/uiSounds.ts`, `utils/soundGate.ts`, `utils/uiSoundsFlag.ts` | On by default behind a kill switch: `UI_SOUNDS_FOR_EVERYONE` set to `false` silences everyone (the rollback), and a device opts out with `?sounds=off` (back in with `?sounds=on`); where they are off no `AudioContext` is made. Synthesised with Web Audio on a context of their own, **never** through the player's `<audio>` or its output (an invariant test reads the files). Every `a`, `button` or `[role=button]` click keys by default; `data-sound="tick"` marks changing section (the nav, the logo, the 404's way home; a swipe asks with `requestUiSound`). **A new control that starts, stops or seeks the music needs `data-ui-sound="off"`**, or it keys over the set's start (a design-system `Button` takes it on a `display: contents` wrapper). Links that leave the site or download are silent on their own. The gate keeps everything silent while a set plays, before the first tap or key, and within 120ms of the last. The context is created and resumed only inside the gesture that asks for a sound. The Story dialog carries `data-ui-sound="off"`: it plays a set's excerpt without the player. |
| Analytics | `apps/web/app/routes/api/signal.ts`, `hooks/useTrackEvent.ts` | `navigator.sendBeacon` on pause, track change and at each checkpoint: every two minutes while a set plays, when the page is hidden, and on `pagehide`. **Never rely on `beforeunload`**: a phone closes the app without it. One listen is many rows, so count `DISTINCT` listens, never rows. Segments under 3s aren't stored. Lands in D1 `plays`. Product events (`routes/api/event.ts`, D1 `events`) go through the same hook; a share or save tap also sends its tap place, one of `TAP_PLACES` in `utils/trackableEvents.ts`. |
| Visit sources | `apps/web/app/utils/visitSource.ts`, `components/VisitSourceTracker.tsx`, `routes/api/visit-source.ts` | One beacon per page load that is a new arrival: a `?ref=` tag, another site's link, or neither (a direct arrival, not sent from the installed app). Read as the module loads, before the router or any effect changes the address. The landing is a label, **never the path**: a ticket's path holds its token. Lands in D1 `visit_sources`. The official tags are `REF_TAGS` in `packages/data/src/refTags.ts`; a link the app builds gets its tag through `withRef` there, **never a `ref=` typed into a string**. |
| Web Analytics beacon | `apps/web/app/utils/rootHead.ts`, tag in `packages/data/src/webAnalytics.ts` | **We inject it ourselves** — Cloudflare's automatic edge injection worked, then silently stopped. That file's header has the evidence and why manual is also the more precise option. Its host must stay allowlisted in the CSP in BOTH `apps/web/app/server.ts` and `public/_headers`. |
| Server entry | `apps/web/app/server.ts`, `apps/admin/app/server.ts` | Forwards `env.DB` as `context.cloudflare.env`; web's also passes `context.request` (`cf-connecting-ip` and the origin) for ticket checkout. See above. Web hands a path to the Pages asset layer only when `isStaticAssetPath` (`utils/staticAssetPath.ts`) says so: an extension of at most 12 characters. Never loosen that bound: a ticket URL ends in a 43-character signature that is all letters and digits one time in four, and the asset layer answers it with a bare 404. |

## Store slice map — `apps/web/app/store/`

Zustand, composed in `index.ts`:

| Slice | Owns |
|---|---|
| `playerSlice` | playback state, per-track resume `positions`, `peaksCache`, `durations`, `hasError`/`playbackBlockedReason`, and the offline playback gate (`canFetchPlaybackBytes`, `wasServedFromIdb`) |
| `offlineSlice` | downloads, `activeDownloadId`, IDB-backed saved-set state, failure classification |
| `catalogueSlice` | live catalogue fetched over the static snapshot |
| `uiSlice` | transient UI state, and `setsView`: the sets page's search text and filters, which outlive a visit to another page and are never persisted |
| `ticketsSlice` | the tickets this device holds, by signed token (plain strings and numbers; the event is looked up from `getEvent` at render time); what `/tickets` draws offline. A ticket's `sentAt` (`markTicketSent` / `keepTicket`) is this device's note that its link was shared from the card, nothing the server knows. Also `celebratedOrders`, the checkout sessions whose confetti has played on this device |

`index.ts` persists a `partialize`d subset to localStorage: `nowPlayingId`,
`positions`, `peaksCache`, `durations`, PWA install booleans, `tickets`,
`celebratedOrders`. **Never persist
`MusicSet` objects** — only IDs, rehydrated via
`getCatalogueSet(catalogueSets, id) ?? getSet(id)`. A persisted object is a
migration hazard the moment the shape changes; an ID isn't. `deferredPrompt` is
excluded deliberately — non-serializable event object.

`isPlaying` is the control surface for external components; `useAudioPlayer`
bridges it to `audio.play()`/`audio.pause()`.

## API route shape

TanStack Start has no `createAPIFileRoute` as of the version pinned in
`pnpm-lock.yaml` (1.167 at the time of writing — check there, not here, if the
API looks different). Use `createFileRoute` with a `server: { handlers }` option:

```ts
export const Route = createFileRoute("/api/example")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        // context.cloudflare?.env?.DB is available here
        return new Response(null, { status: 204 });
      },
    },
  },
});
```

A route with only `server.handlers` and no `component` is a pure endpoint — the
router never tries to render it. Use `createServerFn` for data fetching from
client code, never a raw `fetch` to an internal API route. The one exception is
`GET /api/figures` (`useFigures`), whose figures must be fresh on every read:
the service worker answers a `GET` to `/_serverFn/*` with the previous response.
