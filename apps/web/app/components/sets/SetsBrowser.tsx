import { getDJ } from "@form-at/data/djs";
import { getEvent } from "@form-at/data/events";
import type { MusicSet } from "@form-at/data/sets";
import { Button } from "@form-at/ui";
import { motion } from "@form-at/ui/tokens";
import { useEffect, useState } from "react";
import { SetCard } from "~/components/SetCard";
import { NightHeading } from "~/components/sets/NightHeading";
import { RemoveAllSavedModal } from "~/components/sets/RemoveAllSavedModal";
import { SavedSpace } from "~/components/sets/SavedSpace";
import { type FilterPanel, SetFilterBar } from "~/components/sets/SetFilterBar";
import { useSaveGate } from "~/hooks/useSaveGate";
import { useStore } from "~/store";
import { savedBytes } from "~/utils/savedSpace";
import {
  type SetFilter,
  filterChoices,
  filterSets,
  groupByNight,
  isFilterActive,
} from "~/utils/setFilters";

// With nothing active the page lists this many nights, the newest that have
// sets; the rest wait behind one control. A filter or a search reads them all.
const NIGHTS_SHOWN = 2;

// A panel left open folds once the page has scrolled this far from where it
// was opened, so it never rides down the list with the pinned block.
const FOLD_AFTER_SCROLL_PX = 24;
// Left after the unfolding animation before the page's place is read, so the
// browser's last move of the scroll has landed.
const FOLD_SETTLE_MS = 100;

// The sets page under its three figures: the pinned search and filters, and
// the list they narrow. The list is derived from the sets and the filter on
// every render; nothing here keeps a second copy of it.
export function SetsBrowser({ sets }: { sets: MusicSet[] }) {
  // What was chosen lives in the store, so it is still there after a visit
  // to another page. The open panel is not: the page comes back folded.
  const { text, djId, eventId, savedOn, showOlder } = useStore((s) => s.setsView);
  const setSetsView = useStore((s) => s.setSetsView);
  const [panel, setPanel] = useState<FilterPanel | null>(null);
  // Cards rise in only with the page: once it has arrived, the cards a
  // search, a filter or a clear brings in just appear.
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    setArrived(true);
  }, []);

  // Saved sets exist only in the installed app: a browser tab never reads the
  // offline library, so it is never offered the filter.
  const inApp = useSaveGate().allow;
  const offlineSets = useStore((s) => s.offlineSets);
  const removeAllSavedSets = useStore((s) => s.removeAllSavedSets);
  const setToast = useStore((s) => s.setToast);
  const [askRemoveAll, setAskRemoveAll] = useState(false);
  const savedChosen = inApp && savedOn;
  // Everything saved that the catalogue knows, whatever else narrows the
  // list: the space used, the question and the removal all read this one list.
  const allSavedIds = sets
    .filter((set) => offlineSets[set.id]?.status === "saved")
    .map((set) => set.id);
  const savedIds = savedChosen ? new Set(allSavedIds) : null;
  const showSavedSpace = savedChosen && allSavedIds.length > 0;
  const nothingSaved = savedChosen && allSavedIds.length === 0;
  const spaceUsed = savedBytes(offlineSets, allSavedIds);

  const filter: SetFilter = { text, djId, eventId, savedIds };
  const active = isFilterActive(filter);
  const matching = filterSets(sets, filter);

  const nights = groupByNight(sets);
  const shownNights = showOlder ? nights : nights.slice(0, NIGHTS_SHOWN);
  const olderNights = showOlder ? [] : nights.slice(NIGHTS_SHOWN);
  const olderSetCount = olderNights.reduce((total, night) => total + night.sets.length, 0);
  const olderNames = olderNights
    .map((night) => getEvent(night.key)?.shortName ?? night.title)
    .join(" · ");

  useFoldOnScroll(panel, setPanel);

  const clear = () => {
    setSetsView({ text: "", djId: null, eventId: null, savedOn: false });
    setPanel(null);
  };

  return (
    <>
      <SetFilterBar
        text={text}
        onText={(value) => setSetsView({ text: value })}
        choices={filterChoices(sets)}
        dj={djId ? (getDJ(djId) ?? null) : null}
        onDj={(id) => {
          setSetsView({ djId: id });
          setPanel(null);
        }}
        night={eventId ? (getEvent(eventId) ?? null) : null}
        onNight={(id) => {
          setSetsView({ eventId: id });
          setPanel(null);
        }}
        saved={inApp ? savedOn : null}
        onSaved={(on) => setSetsView({ savedOn: on })}
        panel={panel}
        onPanel={setPanel}
        matchCount={active ? matching.length : null}
        onClear={clear}
      />

      {!active &&
        shownNights.map((night) => (
          <section key={night.key} className="mb-10">
            <NightHeading title={night.title} date={night.date} />
            <ul className="space-y-px">
              {night.sets.map((set, index) => (
                <li key={set.id}>
                  <SetCard set={set} index={index} underNight entry={!arrived} />
                </li>
              ))}
            </ul>
          </section>
        ))}

      {!active && olderSetCount > 0 && (
        <div className="flex flex-col items-center gap-2 mb-10">
          <Button
            variant="secondary"
            className="min-h-11"
            onClick={() => setSetsView({ showOlder: true })}
          >
            older nights · {olderSetCount} {olderSetCount === 1 ? "set" : "sets"}
          </Button>
          <p className="text-[11px] text-grey/60 tracking-widest">{olderNames}</p>
        </div>
      )}

      {showSavedSpace && <SavedSpace bytes={spaceUsed} count={allSavedIds.length} />}

      {active && matching.length > 0 && (
        <ul className="space-y-px">
          {matching.map((set, index) => (
            <li key={set.id}>
              <SetCard
                set={set}
                index={index}
                showSavedSize={savedChosen}
                manageInPlace={savedChosen}
                entry={!arrived}
              />
            </li>
          ))}
        </ul>
      )}

      {nothingSaved && (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <p className="text-sm text-grey tracking-widest">nothing saved yet</p>
          <p className="text-xs text-grey/60 leading-relaxed">
            tap the save icon on a set to keep it here and play it with no signal.
          </p>
        </div>
      )}

      {active && matching.length === 0 && !nothingSaved && (
        <div className="flex flex-col items-center gap-4 py-16">
          <p className="text-sm text-grey tracking-widest">no sets match</p>
          <Button variant="secondary" className="min-h-11" onClick={clear}>
            clear
          </Button>
        </div>
      )}

      {showSavedSpace && (
        <>
          <div className="flex justify-center mt-8">
            <Button variant="secondary" className="min-h-11" onClick={() => setAskRemoveAll(true)}>
              remove all
            </Button>
          </div>
          <RemoveAllSavedModal
            open={askRemoveAll}
            onClose={() => setAskRemoveAll(false)}
            onRemoveAll={() => {
              removeAllSavedSets(allSavedIds).catch(() => {
                setToast("could not remove — try again");
              });
            }}
            count={allSavedIds.length}
            bytes={spaceUsed}
          />
        </>
      )}
    </>
  );
}

// Folds an open panel once the visitor scrolls away from where it was opened.
// On a scrolled page that place is read only after the panel has finished
// unfolding: the block grows as it opens, and a browser that anchors the
// scroll moves the page by itself to keep the list where it was. Measured
// from the tap, that move alone would fold the panel the moment it opened.
// At the page's start nothing is anchored, so the place is known at once.
// Runs again for each panel, since one unfolds as the other folds. Takes the
// state setter itself, whose identity never changes.
function useFoldOnScroll(panel: FilterPanel | null, setPanel: (panel: null) => void) {
  useEffect(() => {
    if (panel === null) return;
    let openedAt: number | null = window.scrollY === 0 ? 0 : null;
    const settled = window.setTimeout(() => {
      openedAt = window.scrollY;
    }, motion.panelFoldMs + FOLD_SETTLE_MS);
    const onScroll = () => {
      if (openedAt === null) return;
      if (Math.abs(window.scrollY - openedAt) > FOLD_AFTER_SCROLL_PX) setPanel(null);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(settled);
      window.removeEventListener("scroll", onScroll);
    };
  }, [panel, setPanel]);
}
