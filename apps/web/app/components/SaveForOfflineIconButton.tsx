import { DownloadIcon, SavedIcon, cn, usePress } from "@form-at/ui";

import type { MusicSet } from "@form-at/data/sets";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { SaveGateModal } from "~/components/SaveGateModal";
import { SavedManageModal } from "~/components/SavedManageModal";
import { useOfflineStateFor, useTriggerDownload } from "~/hooks/useOfflineDownload";
import { useSaveGate } from "~/hooks/useSaveGate";
import { useStore } from "~/store";

// Compact save-for-offline indicator + action for set-list cards. Sibling
// of <ShareIconButton> + <CirclePlayButton> in the card's action slot.
//
// Gate semantics: identical to <SaveForOfflineButton> — per-state UI (saved
// tick, progress ring, quota red) renders ONLY when `allow: true` (standalone).
// In a browser tab the icon always shows the plain grey download glyph and a
// tap opens <SaveGateModal>, never starts a download: a tab user has no concept
// of "downloaded" or "evicted".
//
// Behaviour rule: actionable states act on the card, needs-context states
// navigate to detail, where the full state-machine surface (cancel modal, quota
// modal, manage modal) already lives. The one exception is a saved set's mark
// with `manageInPlace`, which opens the manage modal on the card.
//
// `e.stopPropagation()` on every tap handler — the parent <Card> has its
// own onClick that navigates to detail; the icon's actions must not also
// trigger that.
type Props = {
  set: MusicSet;
  /** A saved set's mark opens the remove question here, instead of going to
   *  the set page. For a list whose purpose is managing saved sets. */
  manageInPlace?: boolean;
};

const buttonBase =
  "flex items-center justify-center shrink-0 w-10 h-10 sm:w-14 sm:h-14 transition-all duration-300 cursor-pointer hover:scale-110";

export function SaveForOfflineIconButton({ set, manageInPlace = false }: Props) {
  // One state renders at a time, so one press serves every branch below.
  const press = usePress<HTMLButtonElement>(0.96);
  const navigate = useNavigate();
  const gate = useSaveGate();
  const offlineState = useOfflineStateFor(set.id);
  const activeDownloadId = useStore((s) => s.activeDownloadId);
  const triggerDownload = useTriggerDownload(set.id, "card");

  const removeOfflineSet = useStore((s) => s.removeOfflineSet);
  const setToast = useStore((s) => s.setToast);

  const [gateOpen, setGateOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);

  // Pre-hydration: hide rather than flash an icon that will disappear.
  if (gate.allow === false && gate.reason === "pending") return null;

  const goToDetail = () => navigate({ to: "/sets/$setId", params: { setId: set.id } });

  // Tab / non-standalone: always show the plain download icon. Tap opens the
  // gate modal. No per-state branching — "saved", "downloading", etc. are
  // app-only concepts and showing them in a tab would be a lie.
  if (gate.allow === false) {
    return (
      <>
        <button
          ref={press.ref}
          {...press.props}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setGateOpen(true);
          }}
          aria-label={`Save "${set.artist} — ${set.title}" for offline listening`}
          className={cn(buttonBase, "text-grey hover:text-gold")}
        >
          <DownloadIcon className="w-5 h-5" />
        </button>
        <SaveGateModal open={gateOpen} onClose={() => setGateOpen(false)} gate={gate} />
      </>
    );
  }

  switch (offlineState.status) {
    case "not-saved":
      return (
        <button
          ref={press.ref}
          {...press.props}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerDownload();
          }}
          aria-label={`Save "${set.artist} — ${set.title}" for offline listening`}
          className={cn(buttonBase, "text-grey hover:text-gold")}
        >
          <DownloadIcon className="w-5 h-5" />
        </button>
      );

    case "downloading": {
      const isThisSet = activeDownloadId === set.id;
      if (!isThisSet) {
        // Another set is downloading. Same icon as not-saved; tap fires the
        // toast via triggerDownload's ONE_DOWNLOAD_AT_A_TIME branch. No
        // visual dim — symmetric with SaveForOfflineButton on detail.
        return (
          <button
            ref={press.ref}
            {...press.props}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerDownload();
            }}
            aria-label={`Save "${set.artist} — ${set.title}" — another download in progress`}
            className={cn(buttonBase, "text-grey hover:text-gold")}
          >
            <DownloadIcon className="w-5 h-5" />
          </button>
        );
      }
      const pct = Math.floor((offlineState.bytesDownloaded / offlineState.bytesTotal) * 100);
      return (
        <button
          ref={press.ref}
          {...press.props}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goToDetail();
          }}
          aria-label={`Downloading "${set.artist} — ${set.title}", ${pct}% — tap for details`}
          className={cn(buttonBase, "text-gold")}
        >
          <ProgressRing pct={pct} />
        </button>
      );
    }

    case "saved": {
      if (!manageInPlace) {
        return (
          <button
            ref={press.ref}
            {...press.props}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goToDetail();
            }}
            aria-label={`Saved offline — open details for "${set.artist} — ${set.title}"`}
            className={cn(buttonBase, "text-gold hover:text-white")}
          >
            <SavedIcon className="w-5 h-5" />
          </button>
        );
      }
      return (
        <>
          <button
            ref={press.ref}
            {...press.props}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setManageOpen(true);
            }}
            aria-label={`Saved offline — manage "${set.artist} — ${set.title}"`}
            className={cn(buttonBase, "text-gold hover:text-white")}
          >
            <SavedIcon className="w-5 h-5" />
          </button>
          <SavedManageModal
            open={manageOpen}
            onClose={() => setManageOpen(false)}
            onRemove={() => {
              removeOfflineSet(set.id).catch(() => {
                setToast("could not remove — try again");
              });
            }}
            setTitle={set.artist}
            bytesTotal={offlineState.bytesTotal}
          />
        </>
      );
    }

    case "failed":
      if (offlineState.reason === "quota") {
        // Quota needs the shortfall + QuotaInfoModal, both on detail.
        return (
          <button
            ref={press.ref}
            {...press.props}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goToDetail();
            }}
            aria-label={`Save "${set.artist} — ${set.title}" failed — not enough storage, tap for details`}
            className={cn(buttonBase, "text-red-400 hover:text-red-300")}
          >
            <DownloadIcon className="w-5 h-5" />
          </button>
        );
      }
      // network / aborted — retry in-place. If another download is now
      // in flight, triggerDownload's sentinel toast handles it.
      return (
        <button
          ref={press.ref}
          {...press.props}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerDownload();
          }}
          aria-label={`Retry saving "${set.artist} — ${set.title}" for offline listening`}
          className={cn(buttonBase, "text-red-400 hover:text-red-300")}
        >
          <DownloadIcon className="w-5 h-5" />
        </button>
      );

    case "evicted":
      return (
        <button
          ref={press.ref}
          {...press.props}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            triggerDownload();
          }}
          aria-label={`Re-save "${set.artist} — ${set.title}" for offline listening`}
          className={cn(buttonBase, "text-grey hover:text-gold")}
        >
          <DownloadIcon className="w-5 h-5" />
        </button>
      );
  }
}

// Inline SVG progress ring — circle circumference 2π·10 ≈ 62.83. No deps,
// no extra DOM weight beyond two <circle>s. Stroke uses `currentColor` so
// the parent button's text-gold cascades into it.
function ProgressRing({ pct }: { pct: number }) {
  const circumference = 2 * Math.PI * 10;
  const filled = (pct / 100) * circumference;
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="10"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.25"
        strokeWidth="2"
      />
      <circle
        cx="12"
        cy="12"
        r="10"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={`${filled} ${circumference}`}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}
