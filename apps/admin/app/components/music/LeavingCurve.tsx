import { cn } from "@form-at/ui";
import { useState } from "react";
import type { SetCurve } from "~/data/music";

const percent = (share: number) => `${Math.round(share * 100)}%`;

// One set's leaving curve: eleven bars, one per tenth of the set, each as
// tall as the share of listens still going there. Plain elements sized by
// percentage, read the same way as the period charts: a bar says its number
// on hover or focus.
export function LeavingCurve({ curve }: { curve: SetCurve & { points: number[] } }) {
  const [active, setActive] = useState<number | null>(null);
  const describe = (index: number) =>
    `${index * 10}% into the set: ${percent(curve.points[index] ?? 0)} of listens still going`;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this groups a chart's bars
    <div role="group" aria-label={`Leaving curve of ${curve.name}`} className="min-w-0">
      <p className="text-sm text-white">{curve.name}</p>
      <p className="text-xs text-grey/50">{curve.listens} listens</p>
      <div className="relative mt-3 ml-8 h-28">
        {[1, 0.5, 0].map((share) => (
          <div
            key={share}
            className="absolute inset-x-0 border-t border-grey/10"
            style={{ bottom: `${share * 100}%` }}
          >
            <span className="absolute right-full -top-2 pr-1.5 font-mono text-[10px] text-grey/50">
              {percent(share)}
            </span>
          </div>
        ))}
        <div className="absolute inset-0 flex items-end gap-1">
          {curve.points.map((share, index) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: the tenths of a set never reorder
              key={index}
              type="button"
              aria-label={describe(index)}
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              onMouseLeave={() => setActive(null)}
              onBlur={() => setActive(null)}
              className="flex h-full min-w-0 flex-1 items-end focus-visible:outline focus-visible:outline-1 focus-visible:outline-white"
            >
              <span
                className={cn(
                  "block w-full rounded-t-card bg-gold",
                  active === index && "brightness-125",
                )}
                style={{ height: `${share * 100}%` }}
              />
            </button>
          ))}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="mt-1 ml-8 flex justify-between font-mono text-[10px] text-grey/50"
      >
        <span>start</span>
        <span>halfway</span>
        <span>end</span>
      </div>
      <output className="mt-2 block min-h-5 font-mono text-xs text-grey">
        {active === null ? "Tap or hover a bar to see its number." : describe(active)}
      </output>
    </div>
  );
}
