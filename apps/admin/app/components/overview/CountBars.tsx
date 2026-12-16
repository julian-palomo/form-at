import { cn } from "@form-at/ui";
import { useState } from "react";
import { plural } from "~/utils/overviewSentences";

export type CountBar = {
  /** What the bar is, in full: "Sunday", "21:00 to 21:59". */
  name: string;
  /** The label under the bar; empty for a bar that shows none. */
  axis: string;
  value: number;
};

interface CountBarsProps {
  /** Names the chart for assistive tech. */
  label: string;
  bars: CountBar[];
  /** What one bar counts, for one and for many: `["listen", "listens"]`. */
  unit: readonly [string, string];
  /** A dashed line at the bar with that index, with its label. */
  marks?: readonly { index: number; label: string }[];
}

// A row of bars of whole counts, read the same way as the pages' other
// charts: a bar says its number on hover or focus. The axis tops out at the
// largest count rounded up to an even number, so its half-way label is whole.
export function CountBars({ label, bars, unit, marks = [] }: CountBarsProps) {
  const [active, setActive] = useState<number | null>(null);
  const describe = (bar: CountBar) => `${bar.name}: ${bar.value} ${plural(bar.value, ...unit)}`;
  const top = Math.max(2, Math.ceil(Math.max(0, ...bars.map((bar) => bar.value)) / 2) * 2);
  const activeBar = active === null ? undefined : bars[active];
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this groups a chart's bars
    <div role="group" aria-label={label} className="min-w-0">
      <div className={cn("relative ml-8 h-28", marks.length > 0 ? "mt-7" : "mt-3")}>
        {[top, top / 2, 0].map((mark) => (
          <div
            key={mark}
            className="absolute inset-x-0 border-t border-grey/10"
            style={{ bottom: `${(mark / top) * 100}%` }}
          >
            <span className="absolute right-full -top-2 pr-1.5 font-mono text-[10px] text-grey/50">
              {mark}
            </span>
          </div>
        ))}
        <div className="absolute inset-0 flex items-end gap-px sm:gap-1">
          {bars.map((bar, index) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: the bars of one chart never reorder, and two can share a name
              key={index}
              type="button"
              aria-label={describe(bar)}
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              onMouseLeave={() => setActive(null)}
              onBlur={() => setActive(null)}
              className="flex h-full min-w-0 flex-1 items-end px-px focus-visible:outline focus-visible:outline-1 focus-visible:outline-white"
            >
              <span
                className={cn(
                  "block w-full rounded-t-card bg-gold",
                  active === index && "brightness-125",
                )}
                style={{ height: `${(bar.value / top) * 100}%` }}
              />
            </button>
          ))}
        </div>
        {marks.map((mark) => (
          <div
            key={`${mark.index}-${mark.label}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 border-l border-dashed border-white/60"
            style={{ left: `${((mark.index + 0.5) / bars.length) * 100}%` }}
          >
            <span
              className={cn(
                "absolute -top-4 whitespace-nowrap text-[10px] text-grey/70",
                // A label in the right half reads leftwards, so it stays inside the chart.
                mark.index >= bars.length / 2 ? "right-1" : "left-1",
              )}
            >
              {mark.label}
            </span>
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="mt-1 ml-8 flex font-mono text-[10px] text-grey/50">
        {bars.map((bar, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the bars of one chart never reorder, and two can share a name
          <span key={index} className="min-w-0 flex-1 whitespace-nowrap text-center">
            {bar.axis}
          </span>
        ))}
      </div>
      <output className="mt-2 block min-h-5 font-mono text-xs text-grey">
        {activeBar ? describe(activeBar) : "Tap or hover a bar to see its number."}
      </output>
    </div>
  );
}
