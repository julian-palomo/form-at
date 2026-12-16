import type { DJ } from "@form-at/data/djs";
import type { Event as FormatEvent } from "@form-at/data/events";
import type { MusicSet } from "@form-at/data/sets";
import type { StateCreator } from "zustand";
import type { ShareTarget } from "~/utils/shareTarget";

// Subset of the experimental BeforeInstallPromptEvent spec we actually touch.
// Not in lib.dom.d.ts because the API is Chromium-only and not in the WHATWG
// spec yet — own the type locally so we don't depend on a globally-augmented
// declaration that could conflict elsewhere.
export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

/** What the sets page has chosen: the search text, the filters, and whether
 *  the older nights are listed. */
export type SetsView = {
  text: string;
  djId: string | null;
  eventId: string | null;
  savedOn: boolean;
  showOlder: boolean;
};

export const NO_SETS_VIEW: SetsView = {
  text: "",
  djId: null,
  eventId: null,
  savedOn: false,
  showOlder: false,
};

export type UiSlice = {
  /** Kept here so the sets page finds its search and filters as they were
   *  after a visit to another page. Never persisted: a fresh start of the
   *  app lists everything. */
  setsView: SetsView;
  setSetsView: (change: Partial<SetsView>) => void;
  toast: string | null;
  setToast: (msg: string | null) => void;
  /** What the open share modal shares (a set, a DJ, an event). `null` means
   * the modal is closed. Never persisted. */
  shareTarget: ShareTarget | null;
  openShareModal: (target: ShareTarget) => void;
  closeShareModal: () => void;
  /** The open Instagram Story flow, `null` when closed: which set, and
   *  which step — the install gate (a browser tab) or the excerpt picker
   *  (the installed app). Never persisted: a MusicSet object is a migration
   *  hazard, and a half-made story has no business surviving a reload. */
  storyFlow: { set: MusicSet; step: "install-gate" | "picker" } | null;
  openStoryFlow: (set: MusicSet, step: "install-gate" | "picker") => void;
  closeStoryFlow: () => void;
  /** The open DJ Story sheet (DjStoryHost), `null` when closed: the DJ, their
   *  next night, and whether the share modal's [ image_story ] tap got
   *  the page link onto the clipboard. Never persisted. */
  djStory: { dj: DJ; nextEvent: FormatEvent | null; linkCopied: boolean } | null;
  openDjStory: (story: { dj: DJ; nextEvent: FormatEvent | null; linkCopied: boolean }) => void;
  closeDjStory: () => void;
  /** Mobile full-screen "now playing" overlay open/closed flag. Mini-player
   *  tap sets this true; close button + route changes set it false.
   *  <FullPlayer> renders null when this is true but `nowPlaying` is null,
   *  so the overlay can't end up empty if something opens it racily. */
  fullPlayerOpen: boolean;
  openFullPlayer: () => void;
  closeFullPlayer: () => void;
  /** True once `appinstalled` has fired in any session, OR the user
   *  self-reported install via the iOS-Safari instruction modal. Persisted
   *  so we remember across visits that the app lives on the home screen
   *  even when launched from a regular browser tab (where `isStandalone()`
   *  reads false). */
  pwaInstalled: boolean;
  /** True if the user closed the install modal without installing. Persisted:
   *  the dismissal is a soft one, by design.
   *
   *  Nothing hides on it today. Every install surface is user-initiated —
   *  <SaveForOfflineButton> on /sets/:setId and <InstallAppButton> on the
   *  home page stay VISIBLE and TAPPABLE regardless of this flag, because a
   *  deliberate tap always reopens the install flow. The flag is the record
   *  of a "not now" for any *automatic / passive* prompting added later.
   *  No dead buttons. */
  pwaInstallDismissed: boolean;
  /** Captured `beforeinstallprompt` event held in memory for InstallAppButton
   *  and SaveForOfflineButton to call `.prompt()` on. **Not persisted** — the
   *  event has a native ref and methods that don't round-trip through JSON.
   *  Re-captured on each page load when Chrome decides to fire it. */
  deferredPrompt: BeforeInstallPromptEvent | null;
  /** Push-notification opt-in, spent-native-ask flag. Its OWN flag rather than
   *  reusing `pwaInstallDismissed`: installing the app and opting into push are
   *  different asks, and a "not now" on one shouldn't silently answer the other.
   *  Set to true after ANY `Notification.requestPermission()` outcome that
   *  isn't `"granted"`.
   *
   *  NOT a source of truth — live `Notification.permission` is, and it can
   *  change outside the app entirely (Android app settings, Chrome site
   *  settings, permission resets). <PushOptInCta> must keep reconciling this on
   *  mount: the flag suppresses only while live permission is still "denied",
   *  and any other live value means it's stale and gets cleared. Without that,
   *  a Block later undone in Android settings locks the CTA out forever.
   *   - explicit Block → hidden while denied; external re-enable un-hides.
   *   - native prompt dismissed without choosing (permission stays "default")
   *     → suppressed for THIS session only, CTA returns next visit. Safe to
   *     let it return, because the CTA opens our own modal rather than the
   *     native dialog. */
  pushOptInDismissed: boolean;
  /** Declined the push soft-prompt modal this SESSION (closed it, or tapped
   *  "not now", without accepting). Deliberately NOT persisted — a third
   *  suppression tier between the other two:
   *   - `pushOptInDismissed` (persisted, forever) is reserved for a spent
   *     NATIVE permission ask — once the browser prompt was declined,
   *     re-nudging is pointless (the browser blocks re-prompting) or nagging.
   *   - This flag covers declining OUR soft prompt, which is exactly the
   *     recoverable "not now" the soft-prompt pattern exists to preserve:
   *     hiding the CTA for the rest of the session respects the no, and
   *     letting it return next visit keeps the ask alive for a "not now"
   *     that meant *not now*. Persisting it would recreate the
   *     near-unrecoverable state the modal was built to avoid.
   *  In-memory store state resets on page load, which IS the session scope. */
  pushOptInDeclinedSession: boolean;
  setPwaInstalled: (v: boolean) => void;
  setPwaInstallDismissed: (v: boolean) => void;
  setDeferredPrompt: (e: BeforeInstallPromptEvent | null) => void;
  setPushOptInDismissed: (v: boolean) => void;
  setPushOptInDeclinedSession: (v: boolean) => void;
};

export const createUiSlice: StateCreator<UiSlice, [], [], UiSlice> = (set) => ({
  setsView: NO_SETS_VIEW,
  setSetsView: (change) => set((s) => ({ setsView: { ...s.setsView, ...change } })),
  toast: null,
  setToast: (msg) => set({ toast: msg }),
  shareTarget: null,
  openShareModal: (target) => set({ shareTarget: target }),
  closeShareModal: () => set({ shareTarget: null }),
  storyFlow: null,
  // Replaces the share modal rather than stacking on it: one dialog at a time.
  openStoryFlow: (s, step) => set({ storyFlow: { set: s, step }, shareTarget: null }),
  closeStoryFlow: () => set({ storyFlow: null }),
  djStory: null,
  // Replaces the share modal too.
  openDjStory: (story) => set({ djStory: story, shareTarget: null }),
  closeDjStory: () => set({ djStory: null }),
  fullPlayerOpen: false,
  openFullPlayer: () => set({ fullPlayerOpen: true }),
  closeFullPlayer: () => set({ fullPlayerOpen: false }),
  pwaInstalled: false,
  pwaInstallDismissed: false,
  deferredPrompt: null,
  pushOptInDismissed: false,
  pushOptInDeclinedSession: false,
  setPwaInstalled: (v) => set({ pwaInstalled: v }),
  setPwaInstallDismissed: (v) => set({ pwaInstallDismissed: v }),
  setDeferredPrompt: (e) => set({ deferredPrompt: e }),
  setPushOptInDismissed: (v) => set({ pushOptInDismissed: v }),
  setPushOptInDeclinedSession: (v) => set({ pushOptInDeclinedSession: v }),
});
