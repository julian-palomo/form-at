import { getDJ } from "@form-at/data/djs";
import { getEvent } from "@form-at/data/events";
import type { MusicSet } from "@form-at/data/sets";
import { Button } from "@form-at/ui";
import { useEffect, useState } from "react";
import { SetCard } from "~/components/SetCard";
import { NightHeading } from "~/components/sets/NightHeading";
import { type FilterPanel, SetFilterBar } from "~/components/sets/SetFilterBar";
import { useSaveGate } from "~/hooks/useSaveGate";
import { useStore } from "~/store";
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

// The sets page under its three figures: the pinned search and filters, and
// the list they narrow. The list is derived from the sets and the filter on
// every render; nothing here keeps a second copy of it.
export function SetsBrowser({ sets }: { sets: MusicSet[] }) {
  const [text, setText] = useState("");
  const [djId, setDjId] = useState<string | null>(null);
  const [eventId, setEventId] = useState<string | null>(null);
  const [savedOn, setSavedOn] = useState(false);
  const [panel, setPanel] = useState<FilterPanel | null>(null);
  const [showOlder, setShowOlder] = useState(false);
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
  const savedIds =
    inApp && savedOn
      ? new Set(sets.filter((set) => offlineSets[set.id]?.status === "saved").map((set) => set.id))
      : null;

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

  useFoldOnScroll(panel !== null, setPanel);

  const clear = () => {
    setText("");
    setDjId(null);
    setEventId(null);
    setSavedOn(false);
    setPanel(null);
  };

  return (
    <>
      <SetFilterBar
        text={text}
        onText={setText}
        choices={filterChoices(sets)}
        dj={djId ? (getDJ(djId) ?? null) : null}
        onDj={(id) => {
          setDjId(id);
          setPanel(null);
        }}
        night={eventId ? (getEvent(eventId) ?? null) : null}
        onNight={(id) => {
          setEventId(id);
          setPanel(null);
        }}
        saved={inApp ? savedOn : null}
        onSaved={setSavedOn}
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
          <Button variant="secondary" className="min-h-11" onClick={() => setShowOlder(true)}>
            older nights · {olderSetCount} {olderSetCount === 1 ? "set" : "sets"}
          </Button>
          <p className="text-[11px] text-grey/60 tracking-widest">{olderNames}</p>
        </div>
      )}

      {active && matching.length > 0 && (
        <ul className="space-y-px">
          {matching.map((set, index) => (
            <li key={set.id}>
              <SetCard set={set} index={index} entry={!arrived} />
            </li>
          ))}
        </ul>
      )}

      {active && matching.length === 0 && (
        <div className="flex flex-col items-center gap-4 py-16">
          <p className="text-sm text-grey tracking-widest">no sets match</p>
          <Button variant="secondary" className="min-h-11" onClick={clear}>
            clear
          </Button>
        </div>
      )}
    </>
  );
}

// Folds an open panel once the page scrolls away from where it was opened.
// Takes the state setter itself, whose identity never changes, so the
// listener is added once per opening.
function useFoldOnScroll(open: boolean, setPanel: (panel: null) => void) {
  useEffect(() => {
    if (!open) return;
    const openedAt = window.scrollY;
    const onScroll = () => {
      if (Math.abs(window.scrollY - openedAt) > FOLD_AFTER_SCROLL_PX) setPanel(null);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [open, setPanel]);
}
