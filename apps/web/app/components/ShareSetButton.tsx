import type { MusicSet } from "@form-at/data/sets";
import { Button } from "@form-at/ui";
import { useTrackEvent } from "~/hooks/useTrackEvent";
import { useStore } from "~/store";
import { setShareTarget } from "~/utils/shareTarget";
import type { TapPlace } from "~/utils/trackableEvents";

// Bare button — no layout wrapper. Callers compose it into rows/columns as
// needed. Two consumers right now: the set detail page (paired with
// SaveForOfflineButton in a shared centred row) and the FullPlayer overlay
// (stacked in a flex col with the open-set-details link).
//
// `place` is where this button sits, recorded with the tap.
type Props = { set: MusicSet; place: TapPlace; className?: string };

export function ShareSetButton({ set, place, className }: Props) {
  const openShareModal = useStore((s) => s.openShareModal);
  const trackEvent = useTrackEvent();

  const handleClick = () => {
    trackEvent("share_click", set.id, place);
    openShareModal(setShareTarget(set));
  };

  return (
    <Button variant="secondary" onClick={handleClick} className={className}>
      share_set
    </Button>
  );
}
