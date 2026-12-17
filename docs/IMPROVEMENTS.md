# Form:at — Improvements

Running list of feature/functional improvements. Tick off as we ship.

## Quick wins

- [x] **#1 — Autoplay next set on end**
  Already implemented in `apps/web/app/hooks/useAudioPlayer.ts` (`onEnded`). When a set ends, the player advances to the next set in `sets[]` and starts playback.

- [x] **#2 — Sharing (deeplink timestamps + share modal)**
  Goal: match the SoundCloud/Mixcloud sharing pattern so listeners actively pass sets around.
  - `?t=<seconds>` URL support: `/sets/<id>?t=1234` jumps to that moment on play.
  - Custom `ShareModal` opened from the set detail page (`[ share_set ]`) and from share icons on each set card. Options: `copy_link`, `copy @ MM:SS` (when this set is playing past 3s), `whatsapp`, `twitter`, `telegram`, `email`.
  - `Toast` system (slides up/down) confirms successful copy.
  - On phones, the full player has the same share button (`ShareSetButton` in `components/player/FullPlayer.tsx`), so listeners share without leaving the audio. The desktop player bar (`DesktopPlayer.tsx`) has none yet.

- [x] **#3 — Continue listening card on home**
  We already persist `nowPlayingId` + `positions`. Surface a top card on `/` that resumes the last set in one tap when those are present.
  Shipped, but not as a separate card: `routes/index.tsx`'s main button is a play/pause toggle for the loaded set — `resume_signal` when it's paused, `pause` while it plays — and with nothing loaded it reads `play_latest` and plays the newest set. Same one-tap-resume outcome, folded into the button rather than a distinct component.

  On the home page's night layout (#15) there is no play button: listening starts from `/sets` while a night's tickets are on sale.

- [x] **#4 — Add to calendar on events**
  `AddToCalendarButton` builds an RFC 5545 `.ics` (TZID=Europe/London) from `event.date / runtime / venue` for Apple Calendar, with Google and Outlook links beside it. Shown on upcoming events only. Util: `apps/web/app/utils/ics.ts`.

## Medium lift, high engagement

- [ ] **#5 — Tracklist / chapters on set pages**
  Add `tracks: [{ time, artist, title }]` to `MusicSet`. Render clickable rows that seek to that moment. Industry standard for DJ mixes; big dwell-time boost.
  Agreed for after 004; tracked in issue #140.

- [ ] **#6 — Sleep timer + speed control**
  Player additions: 15/30/60-min sleep, 0.75x/1x/1.25x speed. Common asks for long mixes.

- [ ] **#7 — "Shuffle the archive" / random set**
  One button on `/sets` (and maybe `/`) that picks a random set and plays it. Fits the explore vibe.

- [x] **#11 — Search/filter input for the sets catalogue** *(shipped 2026-12-16, issue #141)*
  `/sets` has a search field and filters (`djs`, `events`, and `saved` in the installed app) pinned at the top, lists the two newest nights with the older ones behind one control, and groups sets under a heading per night. Saved sets are managed inside this page (issue #192): with `saved` chosen it shows the space they use, and each card shows its size and removes its set in place. The note below is the item as it stood before.
  Not needed yet — same revisit trigger PWA_PROGRESS.md already uses for the deferred manage-offline-sets view: earns its place once the catalogue grows past ~10-15 sets, where scanning every card becomes a chore. The catalogue has 10 sets (`packages/data/src/sets.generated.ts`) and 13 once the 004 sets are up, so the trigger has arrived: tracked in issue #141, which rethinks `/sets` as a whole.
  **Context update (2026-08-04):** this threshold used to require someone manually running a migration/seed script to add a set. Now that `apps/admin` has a self-serve upload form (PR4, 2026-07), adding a set is a few form fields and a click — the same trigger condition arrives much sooner than when this was written, on whatever cadence Julian actually uploads at rather than an engineering-effort-gated one.

- [x] **#17 — Motion and sound in the web app** *(shipped: motion in #173 and #174, sound in #175; epic #145)*
  Motion and sound, inspired by julianpalomo.dev. Motion: durations from budgets in `motion` (`packages/ui/src/tokens.ts`), press feedback, the nav cursor, the page leave and block rise, the play ripple, the buy buttons' pulse on view and the wordmark entrance (`docs/adr/2026-12-16-motion-budgets.md`, `2026-12-16-motion-feedback.md`). Sound: three short interface sounds synthesised with Web Audio, on by default with no toggle and never while a set plays; `UI_SOUNDS_FOR_EVERYONE` is the kill switch, and `?sounds=off` opts a device out (`docs/adr/2026-12-17-interface-sounds.md`). Rejected in the prototype, not to re-propose: motion that moves with the music, the gold scanline wipe, the wordmark's cursor and scanline variants, and any sound on play, pause or seek.

- [x] **#12 — Archive Cloudflare RUM data into D1 before it degrades** *(shipped 2026-08-11)*
  Built in four steps: `rum_daily` table, `apps/rum-archiver` (standalone Worker, `crons = ["17 3 * * *"]`), the `visits_history` card, and a pull-only staleness disclosure. Full reasoning — the upsert quality guard, the real-zero-vs-uncovered-day distinction, and the archive/diagnostic cross-validation — is in PWA_PROGRESS.md → *Archiving Cloudflare RUM into D1 before it degrades*. The pre-build reasoning (why 7 days, why a Worker and not GitHub Actions' `schedule`, which disables itself after 60 days without a commit) is in git: `git show 3975060:docs/IMPROVEMENTS.md`.

- [ ] **#13 — Instagram Story video: follow-ups deliberately left out of v1**
  Live on Android; iOS still behind `?story=on` until it's tested on an iPhone (design and device results: TECH_DEBT.md item 30, `spikes/instagram-story/`). Deferred on purpose:
  - [x] ~~**CBR warning at admin upload.**~~ **Shipped:** the Story excerpt seeks by byte offset, exact only for CBR MP3s, and refuses to make a Story from anything else. The upload form now warns, without blocking, when the chosen MP3 has a `Xing`/`VBRI` tag or no `Info` tag (`readMp3Encoding` in `apps/admin/app/utils/validateUpload.ts`, reading the first frame with `@form-at/data/mp3Header`, the same reader the excerpt uses). `master-set process` always writes CBR.
  - **Offline clipping in the installed app.** v1's entry is online-only; offline shows a clear message. The excerpt fetch already goes through `withAppContext`, so for a saved set the SW's audio route answers the Range request from the IDB copy via `createPartialResponse` (verified in a desktop production build with the connection cut mid-pick, not on a device). What's left is letting `StoryEntry` open offline for saved sets only. Browser tabs stay online-only regardless (tabs never read the offline library).
  - [x] ~~**Artwork / DJ photo choice in the picker.**~~ **Shipped without a choice:** the card is the DJ's photo, cropped to the square (upper-biased, for the faces), over the set's artwork as a faint background; a set with no DJ or no photo keeps the artwork in the card. PWA_PROGRESS.md → *"Story video: DJ photo card and artwork background"*.
  - [x] ~~**Fine-resolution peaks generated at upload (~10/s)**~~ **Shipped** as `peaks-fine.bin` (1 byte per value, square-root companded; `packages/data/src/finePeaks.ts`), required by the admin upload and backfilled for the existing sets by `apps/web/scripts/backfill-fine-peaks.ts`. The zoomed strip draws from it and decodes audio only once a drag stops, for preview and recording. Not saved offline: offline, the strip falls back to decoding the saved copy. PWA_PROGRESS.md → *"Fine-resolution peaks for the Story picker"* has the measurements.

- [x] **#14 — DJ Story image (promote a DJ's next night on Instagram)**
  `[ image_story ]` in the `instagram:` section (first in the modal) of a DJ page's share modal (the same section that holds the set Story video on a set page), for everyone (browser tab or installed app): a 1080×1920 JPEG drawn in the browser — the Form:at wordmark (the same as the set Story's), the DJ's photo across the content width, their name, their next night (`[ 004 · sat 05.12 · stereo ]`, the page's short label with the venue; the wordmark already says Form:at) or, with none announced, `[ resident ]` / `[ guest ]`, and formatglasgow.com, all inside Instagram's safe zone; the link sticker goes below it by hand. Two photo treatments, switchable in the sheet's preview before sharing: form:at (the default: gold duotone card over a purple-tinted background) and raw (the photo as it is, over a neutral background). The background is always the photo blurred past legibility and darkened, and the text is never treated. Tried and dropped, not to be re-proposed: gold, purple and scan, and glitch (red/blue channel split plus shifted slices), because distorting the photo competes with the DJ for attention. Shared as a file where the browser can (`navigator.canShare({ files })`), downloaded otherwise; the DJ page's link is copied first for Instagram's link sticker. Counted as `dj_story_open` / `dj_story_shared` / `dj_story_downloaded`. Where it lives: `.claude/rules/stories.md`, "DJ Story image". Open:
  - **Device check.** Not yet run on a phone: whether Android's share sheet offers Instagram Stories for the JPEG and it publishes whole, and the same on an iPhone (TECH_DEBT.md item 30's device access).
  - **Admin dashboard.** The admin Overview counts `dj_story_shared` and `dj_story_downloaded` together as "Download or share a DJ Story"; `dj_story_open` is stored but shown nowhere yet.
  - **Several photos per DJ.** Out of scope for v1. The data change: `DJ.photo?: string` becomes `photos?: string[]` (the first is the page's and the OG banner's), and the sheet adds a photo row beside the treatments; `optimize-images` already handles any file name under `images-source/djs/`.

## Bigger but worth it

- [x] **#15 — Home page points at the next night**
  While the next night's tickets are on sale the home page is that night: its artwork on the page's black, one line (`sat 5 dec · stereo · 23:00`) and one button, `get_tickets_for_004`, to the event page. A device that holds a ticket gets `your_tickets_for_004` to `/tickets` instead. The rest of the time it is the manifesto and `play_latest`. Under both: `[ community ]` (the WhatsApp community), `[ instagram ]`, `[ install_the_app ]`. The phone's bottom bar reads `tix`. Taps are counted (`home_*_click` in `trackableEvents.ts`).
  - **Dropped, do not re-propose:** `[ bookings ]` on the home page. Promoters reach the collective through other channels, and no one ever wrote to the address unprompted. Also dropped from the night layout after being tried in renders: the manifesto, the play button, the line-up, and section labels such as `next_transmission`, which took space and attention from the one button.
  - **Open:** what the home shows for a night that is announced but not on sale yet, or sold out (today: the listening layout), and for a night without `homeArt` (today: the line and the button, no image). Issue #138 tracks it. A night turns `past` on its own once its date has gone (`hasEnded` in `packages/data/src/events.ts`): there is no status to flip by hand.

- [x] **#16 — Ticket sales on the site** *(shipped for 004, epic #95)*
  A night's tickets are bought on its event page through Stripe Checkout, 1 to 10 per order, with no login and no app needed. Each ticket is a QR kept on the device (the Tickets tab, `/tickets`), and the email sends one link per ticket to the page that draws it; a ticket can be sent to a friend, and anyone can recover their tickets by email while a sale is open or sold out, or while the device holds a ticket for a night to come. Once its night has ended, a ticket moves into the tab's `past nights` fold without its QR, and the tab shows the next night's sale and its buy block (#208). In admin, the Nights page (`/tickets`: how a night sold and went, and its orders) and the door (`/door`): check-in by QR, and door sales at a fixed door price set on the page. Decisions: `docs/adr/2026-11-08-*.md`; where it lives: `.claude/rules/data-r2-d1.md`, "Tickets".
  - **Open:** the next night's sales at one fixed price (issue #137); the site's own email addresses and the ticket email's reply-to (issue #139); refunds still by hand in Stripe and D1 (TECH_DEBT.md item 38).
  - **Decided for 005, not now:** single-use discount codes, and a marketing opt-in at checkout.

- [ ] **#8 — Full PWA (install + share routing + offline + polish)**
  Manifest is already in place. Take Form:at from "web app with a manifest" to a real installable PWA with native-app-quality UX. Four phases.

  **Status (checked against the code, 2026-12-15): Phases 1-3 fully shipped. Phase 4: 1 of its 5 items is live** (saved sets managed in the sets page, 2026-12-16) — the update notification shipped and was then removed on purpose.

  ### Phases 1-3 ✅ shipped
  - **1, installable:** `public/manifest.json` (standalone, icons, `launch_handler`), the SW registered from `app/utils/rootHead.ts`, and the install button (`InstallAppButton.tsx`, `installCapability.ts`, `installPromptStash.ts`).
  - **2, shared links open the app:** Android opens `formatglasgow.com` links in the installed app; iOS gets `launch_handler: navigate-existing` and the in-app browser banner (`inAppBrowser.ts`, `InAppBrowserBanner.tsx`).
  - **3, offline:** the app shell precached, artwork cached as visited (`artwork-v1`), `[ save_for_offline ]` on the set page and as an icon on each list card, and offline plays queued for Background Sync (`beacon-queue.ts`).
  The full phase write-ups are in git: `git show 3975060:docs/IMPROVEMENTS.md`.

  ### Phase 4 — Polish (1 of 5 live)
  - [ ] Per-device splash screens (iOS especially). Not found in the codebase.
  - [~] ~~Update notification when a new deploy is live ("new build — tap to reload").~~ **Shipped, then deliberately removed — do not re-propose.** `UpdateToast` interrupted the very session it was meant to protect, and any prompt-or-reload variant reintroduces the mid-playback-cutoff failure it was built to avoid. New builds now activate silently on the next cold start. Full rationale and the accepted trade-off (an indefinitely-open client stays on the old version) in PWA_PROGRESS.md's "SW update flow" section.
  - [ ] iOS heartbeat so the PWA doesn't get evicted by the 14-day storage cleanup. Not found in the codebase.
  - [x] Saved sets managed inside the sets page (issue #192): with `saved` chosen in the installed app, the page shows the space the saved sets use and what the browser estimates is left, each card shows its set's size and removes it in place, and `[ remove all ]` asks first. No separate view. Orphan artwork is kept on purpose (TECH_DEBT.md item 16).
  - [ ] **FullPlayer header layout for iOS PWA standalone mode.** Currently the overlay's header pads itself by `safe-area-inset-top + 1.5rem`, which is the safe default everywhere. In a true iOS PWA-installed context with a notch / Dynamic Island, the more native pattern is to put `› now_playing` on the **left of the island** and `[ × ]` on the **right of the island** with the island filling the gap — like the iOS status bar layout. Requires `viewport-fit=cover`, detection via `window.matchMedia('(display-mode: standalone)')`, and horizontal offsets that clear the system time / indicators (≈5rem each side). Degrades cleanly to current behaviour outside PWA mode. Skipped during Phase 2.5 of the player work because we're not on the PWA install path yet — revisit during this phase. Still true on 2026-12-15: `FullPlayer.tsx`'s header is still the plain `safe-area-inset-top + 1.5rem` padding, no `matchMedia`/island-aware split.

  ### Honest trade-offs
  - **Wins**: free distribution channel; home-screen presence creates ownership; lock-screen player becomes first-class; Android shared links route into the PWA; offline listening is a real retention hook.
  - **Costs**: iOS support is second-class; iOS evicts storage after ~14 days of inactivity (can wipe offline sets); service worker adds a cache-staleness failure mode; install discovery on iOS is brutal (no automatic prompt — has to be in the Share sheet).

- [ ] **#9 — Per-DJ stats**
  Aggregate plays and top territories on `/djs/:id`. D1 already has the data — just a new server fn.

- [ ] **#10 — Native-app handoff for social links on iOS**
  Android already opens the native app via `intent://` URLs (see `utils/deeplink.ts`). iOS currently relies on Apple's Universal Links — works for major platforms (Instagram, Spotify, SoundCloud) but only when the user hasn't told iOS to keep links in Safari. Add a best-effort iOS path:
  - On `iPhone|iPad|iPod` UA + a known platform handle, try the app URL scheme (`instagram://user?username=…`, `spotify:user:…`, `twitter://user?screen_name=…`).
  - Use a `visibilitychange` listener as fallback: if the page becomes hidden within ~1.5s, the app opened — cancel fallback. Otherwise navigate to the web URL.
  - **Trade-offs**: Apple has been hostile to URL schemes; some apps drop them; false-fire fallbacks happen if the user returns to the page quickly. Acceptable risk for major platforms, but not worth doing for every social. Pair with PWA install onboarding (Phase 1 / 2 of #8) for the best overall iOS story.
