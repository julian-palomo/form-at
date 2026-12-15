import { Button, Modal, TextButton, cn } from "@form-at/ui";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type PushSubscribeOutcome,
  isPushSupported,
  useSubscribeToPush,
} from "~/hooks/usePushSubscription";
import { useTrackEvent } from "~/hooks/useTrackEvent";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Fired when the modal is closed without the user accepting the ask
   *  (no notify_accepted) — the parent suppresses the CTA for the session.
   *  NOT fired after an accept, even a failed one: a failed subscribe must
   *  leave the CTA retryable. */
  onDeclined: () => void;
  /** Fired with the subscribe result so the parent can re-read
   *  `Notification.permission` / subscription state and re-gate the CTA. */
  onOutcome: (outcome: PushSubscribeOutcome) => void;
};

// Local UI phases of the subscribe ask. "denied" and
// "failed" are DISTINCT states because their user-side fixes differ:
// denied is a spent native prompt (only device settings can undo it —
// transparency, no dead retry button), failed is a transient subscribe
// error after a successful grant (retry is legitimate and cheap, since
// `Notification.requestPermission()` resolves instantly once granted).
//
// "busy" and "resuming" are both in-flight states but read differently ON
// PURPOSE — a visible "setting up notifications…" page makes the modal look
// like it's turning pages by itself for the few hundred ms subscribe() takes
// (see docs/PWA_PROGRESS.md's "busy phase read as the modal turning pages" entry):
//   "busy" — the native-dialog path (user tapped enable_notifications; the
//     OS permission sheet may be up). The ASK CONTENT STAYS ON SCREEN,
//     dimmed and disabled, so the modal's visible content changes exactly
//     once (ask → outcome) rather than ask → busy → outcome.
//   "resuming" — the direct-subscribe path (permission already granted, no
//     ask was ever shown). Renders nothing (geometry still pinned by
//     min-h) — there's no honest copy to show before the outcome is known,
//     and the window is short enough that it is deliberately not covered
//     with loading copy at all.
type SubscribePhase = "idle" | "busy" | "resuming" | "subscribed" | "denied" | "failed";

// Soft-prompt modal behind the installed app's `notify_me` CTA — the
// pre-permission pattern: the native browser permission dialog must NOT
// fire until the user accepts THIS modal. A native "Block" is nearly
// unrecoverable (the browser refuses to re-prompt); our own "not now"
// stays recoverable.
//
// Installed app only: push subscriptions are app-only product policy, and
// notify_me never renders in a browser tab (PushOptInCta), whose install
// ask is InstallAppButton's. Accept → `useSubscribeToPush()` (which owns the
// native permission request + subscribe + POST). Decline → close,
// session-only CTA suppression. When permission is ALREADY granted
// (granted-but-unsubscribed — a subscribe that failed after its grant),
// there's no ask to make: the modal skips the prompt and resumes the
// subscribe directly on open.
export function PushOptInModal({ open, onClose, onDeclined, onOutcome }: Props) {
  const subscribe = useSubscribeToPush();
  const trackEvent = useTrackEvent();

  const [phase, setPhase] = useState<SubscribePhase>("idle");
  // Tracks whether the user accepted an ask during THIS open — read at close
  // time to decide decline semantics. A ref, not state: it never drives
  // rendering, and the close handler needs the current value synchronously.
  const engagedRef = useRef(false);

  // Stable (useCallback) because the open-effect below depends on it — an
  // unstable identity would re-fire the effect mid-open and re-run the
  // resume subscribe on every parent render.
  const applyOutcome = useCallback(
    (outcome: PushSubscribeOutcome) => {
      onOutcome(outcome);
      if (outcome === "subscribed") setPhase("subscribed");
      else if (outcome === "denied") setPhase("denied");
      // "failed" and "unsupported" both land here; "unsupported" is unreachable
      // in practice (the CTA only offers this variant when isPushSupported()).
      else setPhase("failed");
    },
    [onOutcome],
  );

  useEffect(() => {
    if (!open) return;
    engagedRef.current = false;
    // Resume path: permission was granted in an earlier session but no
    // subscription survived (the subscribe after the grant failed). There
    // is no ask left to make and no native prompt that could fire, so the
    // soft prompt would be noise — subscribe directly instead.
    // `Notification.permission` is read HERE, not taken as a prop or dep:
    // a prop would flip mid-open when a normal accept lands its grant, and
    // this effect re-firing on that flip would subscribe a second time.
    // Engaged from the start — closing a failed resume is not a decline
    // (the CTA must stay retryable) — and no notify_* events fire: the
    // funnel measures the soft prompt, and this path never shows one.
    if (isPushSupported() && Notification.permission === "granted") {
      engagedRef.current = true;
      setPhase("resuming");
      void subscribe().then(applyOutcome);
      return;
    }
    setPhase("idle");
    trackEvent("notify_prompt_shown");
  }, [open, subscribe, applyOutcome, trackEvent]);

  const handleClose = () => {
    if (!engagedRef.current) {
      trackEvent("notify_declined");
      onDeclined();
    }
    onClose();
  };

  const handleAccept = async () => {
    engagedRef.current = true;
    trackEvent("notify_accepted");
    setPhase("busy");
    applyOutcome(await subscribe());
  };

  // Shared between "idle" and "busy" — same content, the only difference is
  // whether it's interactive. Keeping ONE JSX shape (rather than a separate
  // busy-specific render) means the in-flight state is a dim/disable
  // transition on the SAME content, not a swap to different content.
  const askContent = (disabled: boolean) => (
    <div
      className={cn(
        "flex flex-col gap-4 transition-opacity",
        disabled && "opacity-50 pointer-events-none",
      )}
    >
      <p className="text-sm text-grey leading-relaxed">
        hear about new sets, events and line-ups before anyone else — a short ping when something
        drops, nothing else.
      </p>
      <p className="text-xs text-grey/70 leading-relaxed">
        your browser will ask to confirm — that part's one tap.
      </p>
      <Button
        variant="secondary"
        onClick={() => void handleAccept()}
        disabled={disabled}
        className="text-left"
      >
        enable_notifications
      </Button>
      <TextButton onClick={handleClose}>not now</TextButton>
    </div>
  );

  const subscribeBody =
    phase === "subscribed" ? (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-white leading-relaxed">notifications on.</p>
        <p className="text-sm text-grey leading-relaxed">
          we'll ping you when something new drops — no spam, just the signal.
        </p>
        <Button variant="secondary" onClick={handleClose} className="text-left">
          done
        </Button>
      </div>
    ) : phase === "denied" ? (
      <p className="text-sm text-grey leading-relaxed">
        notifications are blocked for Form:at at the browser level. if you change your mind, allow
        notifications for <span className="text-white">formatglasgow.com</span> in your device
        settings — we can't re-ask from here.
      </p>
    ) : phase === "resuming" ? null : phase === "failed" ? (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-grey leading-relaxed">
          something went wrong subscribing — usually a network hiccup. your permission is granted;
          trying again won't re-prompt.
        </p>
        <Button variant="secondary" onClick={() => void handleAccept()} className="text-left">
          try_again
        </Button>
        <TextButton onClick={handleClose}>not now</TextButton>
      </div>
    ) : (
      askContent(phase === "busy")
    );

  // Groups phases that render the SAME visible content under one key, so
  // React doesn't remount (and re-fade) across a dim/disable transition —
  // only a genuine content change (ask → outcome) gets the fresh mount +
  // fade-in. "resuming" gets its own key purely for correctness; it has no
  // content to preserve identity for.
  const geometryKey = phase === "busy" ? "idle" : phase;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      ariaLabel="Form:at — get notified about new sets and events"
      title={
        <div className="text-xs text-grey tracking-widest truncate">
          › <span className="text-white">notify_me</span>
        </div>
      }
    >
      {/* Phase transitions must read as ONE modal changing state, not a
          chain of modals (field bug 2026-07-19): the <dialog> is centered
          with `inset-0 m-auto h-fit`, so any body-height change resizes AND
          recenters it — with the OS permission sheet interleaved between
          the ask and the outcome, the jump read as a second modal. min-h
          pins the geometry near the tallest phase (the idle ask) so busy/
          success/denied hold the same footprint. Keyed on `geometryKey`,
          not `phase` (2026-07-20): idle → busy must NOT remount — that's a
          dim/disable transition on the same content — only a genuine
          content change (ask → outcome) gets the fresh mount + fade-in. */}
      <div key={geometryKey} className="animate-fade-in min-h-48">
        {subscribeBody}
      </div>
    </Modal>
  );
}
