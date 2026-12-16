import type { DJ } from "@form-at/data/djs";
import type { Event } from "@form-at/data/events";
import { Button, Label, cn, usePress } from "@form-at/ui";
import { motion } from "@form-at/ui/tokens";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Image } from "~/components/Image";
import { Z } from "~/styles/z";
import { type FilterChoices, oneLineDjName } from "~/utils/setFilters";

export type FilterPanel = "djs" | "events";

type Props = {
  text: string;
  onText: (text: string) => void;
  choices: FilterChoices;
  dj: DJ | null;
  onDj: (id: string | null) => void;
  night: Event | null;
  onNight: (id: string | null) => void;
  /** Null where the saved filter isn't offered: a browser tab. */
  saved: boolean | null;
  onSaved: (on: boolean) => void;
  panel: FilterPanel | null;
  onPanel: (panel: FilterPanel | null) => void;
  /** How many sets match, or null while nothing is active. */
  matchCount: number | null;
  onClear: () => void;
};

// Every control is at least 44px tall, the smallest target a thumb hits
// reliably; the visible text is smaller than its tap area.
const control = "min-h-11 px-2 text-base tracking-widest";
const toggle = cn(control, "text-grey hover:text-white transition-colors cursor-pointer");
const chosen = cn(control, "px-1 tracking-wide text-gold hover:text-gold");

// The sets page's search field and filters. The block stays at the top of the
// screen while the list scrolls under it, which needs every ancestor up to the
// page to be free of a scroll container: SwipeNavigator's wrapper clips with
// `overflow-x: clip` for that reason.
export function SetFilterBar({
  text,
  onText,
  choices,
  dj,
  onDj,
  night,
  onNight,
  saved,
  onSaved,
  panel,
  onPanel,
  matchCount,
  onClear,
}: Props) {
  const stuck = useStuck();
  const savedPress = usePress<HTMLButtonElement>(0.96);
  const flip = (which: FilterPanel) => onPanel(panel === which ? null : which);
  const countLabel =
    matchCount === null ? "" : `${matchCount} ${matchCount === 1 ? "set" : "sets"}`;

  return (
    <>
      <div ref={stuck.sentinel} aria-hidden="true" />
      {/* data-pinned: PageLeave leaves it out of the leaving page's copy. */}
      <div
        data-pinned
        className={cn(
          "sticky top-[env(safe-area-inset-top)] -mx-6 px-6 md:mx-0 md:px-0 pt-3 pb-2 mb-6 bg-black",
          Z.pinnedFilters,
          // In the installed app the page draws under the status bar. Once the
          // block is pinned below it, this strip keeps the cards from showing
          // through between the two.
          stuck.isStuck &&
            "before:absolute before:inset-x-0 before:bottom-full before:h-[env(safe-area-inset-top)] before:bg-black",
        )}
      >
        <div className="flex items-center h-11 border border-white/15 focus-within:border-gold transition-colors">
          <span className="w-11 text-center text-gold" aria-hidden="true">
            ›
          </span>
          <input
            type="search"
            value={text}
            onChange={(e) => onText(e.target.value)}
            placeholder="search dj or event"
            aria-label="Search sets by DJ or event"
            enterKeyHint="search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            // 16px text: iOS zooms the page on focus for anything smaller.
            className="flex-1 min-w-0 h-full bg-transparent text-base text-center text-white tracking-widest placeholder:text-grey/50 outline-none [&::-webkit-search-cancel-button]:appearance-none"
          />
          <span className="w-11 h-full">
            {text !== "" && (
              <button
                type="button"
                onClick={() => onText("")}
                aria-label="Clear search"
                className="w-full h-full text-grey hover:text-white transition-colors cursor-pointer"
              >
                ×
              </button>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-1 mt-3">
          {dj ? (
            <Button
              variant="secondary"
              className={chosen}
              aria-label={`Remove filter: ${dj.name}`}
              onClick={() => onDj(null)}
            >
              {oneLineDjName(dj.name)}
            </Button>
          ) : (
            <PanelToggle label="djs" open={panel === "djs"} onClick={() => flip("djs")} />
          )}
          {night ? (
            <Button
              variant="secondary"
              className={chosen}
              aria-label={`Remove filter: ${night.shortName}`}
              onClick={() => onNight(null)}
            >
              {night.shortName}
            </Button>
          ) : (
            <PanelToggle label="events" open={panel === "events"} onClick={() => flip("events")} />
          )}
          {saved === true && (
            <Button
              variant="secondary"
              className={chosen}
              aria-label="Remove filter: saved"
              onClick={() => onSaved(false)}
            >
              saved
            </Button>
          )}
          {saved === false && (
            <button
              type="button"
              ref={savedPress.ref}
              {...savedPress.props}
              className={toggle}
              onClick={() => onSaved(true)}
            >
              saved
            </button>
          )}
        </div>

        <Fold open={panel === "djs"}>
          <ChoiceRow label="Filter by DJ">
            <ChoiceGroup label="residents">
              {choices.residents.map((resident) => (
                <DjChoice key={resident.id} dj={resident} onChoose={onDj} />
              ))}
            </ChoiceGroup>
            <ChoiceGroup label="guests">
              {choices.guests.map((guest) => (
                <DjChoice key={guest.id} dj={guest} onChoose={onDj} />
              ))}
            </ChoiceGroup>
          </ChoiceRow>
        </Fold>

        <Fold open={panel === "events"}>
          <ChoiceRow label="Filter by event">
            <div className="flex gap-3 pt-1">
              {choices.nights.map((event) => (
                <NightChoice key={event.id} night={event} onChoose={onNight} />
              ))}
            </div>
          </ChoiceRow>
        </Fold>

        <p className="flex items-center justify-center gap-3 text-base text-grey tracking-widest">
          <output>{countLabel}</output>
          {matchCount !== null && (
            <Button variant="secondary" className={control} onClick={onClear}>
              clear
            </Button>
          )}
        </p>
      </div>
    </>
  );
}

// True once the page has scrolled past the block's own place, so the block is
// held at the top. Read from a marker just above it; there is no CSS state
// for a stuck element.
function useStuck() {
  const sentinel = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);

  useEffect(() => {
    const marker = sentinel.current;
    if (!marker || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setIsStuck(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(marker);
    return () => observer.disconnect();
  }, []);

  return { sentinel, isStuck };
}

function PanelToggle({
  label,
  open,
  onClick,
}: { label: string; open: boolean; onClick: () => void }) {
  const press = usePress<HTMLButtonElement>(0.96);
  return (
    <button
      type="button"
      ref={press.ref}
      {...press.props}
      className={toggle}
      aria-expanded={open}
      onClick={onClick}
    >
      {label}{" "}
      <span className="text-gold" aria-hidden="true">
        {open ? "▴" : "▾"}
      </span>
    </button>
  );
}

// Folds its content open and shut by animating the grid row from 0fr to 1fr,
// which needs no measured height. Shut, the content is out of the tab order
// and the accessibility tree.
function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows] ease-out",
        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
      )}
      style={{ transitionDuration: `${motion.panelFoldMs}ms` }}
    >
      <div className="overflow-hidden min-h-0" aria-hidden={!open} inert={!open}>
        {children}
      </div>
    </div>
  );
}

// A row of choices that scrolls sideways when it doesn't fit. `data-no-tab-swipe`
// tells SwipeNavigator that a drag starting here scrolls the row and must not
// change tab; `touch-pan-x` hands that drag to the browser.
function ChoiceRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset
      aria-label={label}
      data-no-tab-swipe
      // `min-w-0`: a fieldset is as wide as its content by default, which
      // would stop the row from scrolling inside the page's width.
      className="min-w-0 overflow-x-auto touch-pan-x [scrollbar-width:none] -mx-6 px-6 md:mx-0 md:px-0"
    >
      <div className="flex gap-5 w-max mx-auto pt-3 pb-2">{children}</div>
    </fieldset>
  );
}

function ChoiceGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <Label className="block mb-2 text-[10px] uppercase tracking-[0.2em] text-grey/60">
        {label}
      </Label>
      <div className="flex gap-3">{children}</div>
    </div>
  );
}

function DjChoice({ dj, onChoose }: { dj: DJ; onChoose: (id: string) => void }) {
  const isResident = dj.type === "resident";
  const press = usePress<HTMLButtonElement>(0.96);
  return (
    <button
      type="button"
      ref={press.ref}
      {...press.props}
      aria-label={dj.name}
      onClick={() => onChoose(dj.id)}
      className="flex flex-col items-center gap-2 w-16 cursor-pointer group"
    >
      <span
        className={cn(
          "block size-14 rounded-full overflow-hidden bg-white/5 ring-1 transition-shadow group-hover:ring-gold",
          isResident ? "ring-gold" : "ring-white/15",
        )}
      >
        {dj.photo && (
          <Image src={dj.photo} alt="" sizes="56px" className="size-full object-cover" />
        )}
      </span>
      <span className="text-[11px] text-grey tracking-tight whitespace-nowrap">
        {oneLineDjName(dj.name)}
      </span>
    </button>
  );
}

function NightChoice({ night, onChoose }: { night: Event; onChoose: (id: string) => void }) {
  const press = usePress<HTMLButtonElement>(0.96);
  return (
    <button
      type="button"
      ref={press.ref}
      {...press.props}
      aria-label={night.title}
      onClick={() => onChoose(night.id)}
      className="flex flex-col items-center gap-2 w-16 cursor-pointer group"
    >
      <span className="block w-14 aspect-[3/4] rounded-card overflow-hidden bg-white/5 ring-1 ring-white/15 transition-shadow group-hover:ring-gold">
        {night.flyer && (
          <Image src={night.flyer} alt="" sizes="56px" className="size-full object-cover" />
        )}
      </span>
      <span className="text-[11px] text-grey tracking-widest whitespace-nowrap">
        {night.shortName}
      </span>
    </button>
  );
}
