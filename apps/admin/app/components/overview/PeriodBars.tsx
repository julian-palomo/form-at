import { cn } from "@form-at/ui";
import { useState } from "react";
import { type Milestone, markerPositions } from "~/utils/milestones";
import { fmtDay } from "~/utils/overviewSentences";
import { PERIOD_DAYS, toWeeks } from "~/utils/period";
import type { Granularity } from "./GranularitySwitch";

type Bar = {
  key: string;
  /** Under the bar; empty where a label would crowd the axis. */
  axisLabel: string;
  /** "week of 30 Nov" or "5 Dec". */
  name: string;
  value: number | null;
  /** Days of the bar that were read, of `daysTotal`. */
  daysRead: number;
  daysTotal: number;
};

function barsFor(daily: (number | null)[], days: string[], granularity: Granularity): Bar[] {
  if (granularity === "days") {
    return daily.map((value, index) => {
      const day = days[index] ?? "";
      // A label on every other Monday: 56 days leave room for four.
      const isLabelled = index % 14 === 0;
      return {
        key: day,
        axisLabel: isLabelled ? fmtDay(day) : "",
        name: fmtDay(day),
        value,
        daysRead: value === null ? 0 : 1,
        daysTotal: 1,
      };
    });
  }
  return toWeeks(daily).map((week, index) => {
    const monday = days[index * 7] ?? "";
    return {
      key: monday,
      axisLabel: fmtDay(monday),
      name: `week of ${fmtDay(monday)}`,
      value: week.value,
      daysRead: week.daysRead,
      daysTotal: 7,
    };
  });
}

// The top of the y-axis: the first of 1, 2, 2.5, 5, 10 (times a power of
// ten) that holds the largest bar, so the axis reads 0, half, top.
function axisTop(largest: number): number {
  if (largest <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(largest));
  return ([1, 2, 2.5, 5, 10].find((step) => step * power >= largest) ?? 10) * power;
}

const stateOf = (bar: Bar) => {
  if (bar.value === null) return "gap";
  return bar.daysRead < bar.daysTotal ? "incomplete" : "read";
};

// Nights, their on-sale days and launches are named on the chart; a push or
// a new set gets its line only, and its name in the line under the chart, or
// 56 days of them would write over each other.
const LABELLED_KINDS: readonly Milestone["kind"][] = ["event", "sale", "launch"];

// An on-sale day's own label names its night and is too long to sit beside
// that night's label a few bars on: the chart says "on sale" and the line
// under the chart says whose.
const chartLabel = (milestone: Milestone) =>
  milestone.kind === "sale" ? "on sale" : milestone.label;

const STRIPES_GOLD =
  "bg-[repeating-linear-gradient(45deg,var(--color-gold)_0_3px,transparent_3px_6px)]";
const STRIPES_GAP =
  "bg-[repeating-linear-gradient(45deg,color-mix(in_srgb,var(--color-grey)_18%,transparent)_0_3px,transparent_3px_6px)]";

interface PeriodBarsProps {
  /** Names the chart: "Hours listened each week". */
  label: string;
  /** One value per day of the period, oldest first; null for a day not read. */
  daily: (number | null)[];
  /** The period's days, oldest first. */
  days: string[];
  granularity: Granularity;
  /** A value with its unit: "8.6 hours", "52 visits". */
  describe: (value: number) => string;
  milestones: readonly Milestone[];
}

// The Overview's chart: one bar a week or a day over the period, the last
// four weeks in gold and the four before dimmer. A bar that wasn't fully read
// is striped and a bar not read at all is a striped gap: neither is drawn as
// a zero. Plain elements sized by percentage, so the text keeps its size at
// any width and no chart library is loaded.
export function PeriodBars({
  label,
  daily,
  days,
  granularity,
  describe,
  milestones,
}: PeriodBarsProps) {
  const [active, setActive] = useState<number | null>(null);
  const bars = barsFor(daily, days, granularity);
  const top = axisTop(Math.max(...bars.map((bar) => bar.value ?? 0)));
  const markers = markerPositions(milestones, {
    startDay: days[0] ?? "",
    bucketDays: granularity === "weeks" ? 7 : 1,
    buckets: bars.length,
    totalDays: PERIOD_DAYS,
  });

  const hasChartLabel = markers.some((marker) => LABELLED_KINDS.includes(marker.milestone.kind));

  const describeBar = (bar: Bar) => {
    if (bar.value === null) return `${bar.name}: not read`;
    const base = `${bar.name}: ${describe(bar.value)}`;
    return bar.daysRead < bar.daysTotal
      ? `${base}, incomplete, ${bar.daysRead} of ${bar.daysTotal} days read`
      : base;
  };
  const activeBar = active === null ? undefined : bars[active];
  const marksOfActive = markers
    .filter((marker) => marker.bucket === active)
    .map((marker) => marker.milestone.label);
  const readout = activeBar
    ? [describeBar(activeBar), ...marksOfActive].join(" · ")
    : "Tap or hover a bar to see its number.";

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this groups a chart's bars
    <div
      role="group"
      aria-label={label}
      // A label sits above the chart's top line: with one, the chart leaves it a row.
      className={hasChartLabel ? "mt-6" : "mt-2"}
    >
      <div className="relative ml-8 h-40">
        {[1, 0.5, 0].map((share) => (
          <div
            key={share}
            className="absolute inset-x-0 border-t border-grey/10"
            style={{ bottom: `${share * 100}%` }}
          >
            <span className="absolute right-full -top-2 pr-1.5 font-mono text-[10px] text-grey/50">
              {top * share}
            </span>
          </div>
        ))}
        <div
          className={cn(
            "absolute inset-0 flex items-end",
            granularity === "weeks" ? "gap-1 sm:gap-1.5" : "gap-px",
          )}
        >
          {bars.map((bar, index) => {
            const state = stateOf(bar);
            const isLastFour = index >= bars.length / 2;
            return (
              <button
                key={bar.key}
                type="button"
                data-state={state}
                aria-label={describeBar(bar)}
                onMouseEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onMouseLeave={() => setActive(null)}
                onBlur={() => setActive(null)}
                className={cn(
                  "flex h-full min-w-0 flex-1 items-end focus-visible:outline focus-visible:outline-1 focus-visible:outline-white",
                  state === "gap" && STRIPES_GAP,
                )}
              >
                {bar.value !== null && (
                  <span
                    data-fill
                    className={cn(
                      "block w-full rounded-t-card",
                      state === "incomplete" ? STRIPES_GOLD : "bg-gold",
                      !isLastFour && "opacity-45",
                      active === index && "brightness-125",
                    )}
                    style={{ height: `${(bar.value / top) * 100}%` }}
                  />
                )}
              </button>
            );
          })}
        </div>
        {markers.map((marker) => (
          <div
            key={`${marker.milestone.date}-${marker.milestone.kind}-${marker.milestone.label}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 border-l border-dashed border-white/60"
            style={{ left: `${((marker.bucket + marker.fraction) / bars.length) * 100}%` }}
          >
            {LABELLED_KINDS.includes(marker.milestone.kind) && (
              <span
                className={cn(
                  "absolute -top-4 whitespace-nowrap text-[10px] text-grey/70",
                  // A label in the right half reads leftwards, so it stays inside the chart.
                  marker.bucket >= bars.length / 2 ? "right-1" : "left-1",
                )}
              >
                {chartLabel(marker.milestone)}
              </span>
            )}
          </div>
        ))}
      </div>
      <div
        aria-hidden="true"
        className={cn("ml-8 mt-1 flex", granularity === "weeks" ? "gap-1 sm:gap-1.5" : "gap-px")}
      >
        {bars.map((bar, index) => (
          <span
            key={bar.key}
            className={cn(
              "min-w-0 flex-1 overflow-visible whitespace-nowrap text-center font-mono text-[10px] text-grey/50",
              // On a phone eight week labels crowd: every other one shows.
              granularity === "weeks" && index % 2 === 1 && "max-sm:invisible",
            )}
          >
            {bar.axisLabel}
          </span>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-grey/70">
        <span>
          <span className="mr-1.5 inline-block size-2.5 bg-gold align-[-1px]" />
          last 4 weeks
        </span>
        <span>
          <span className="mr-1.5 inline-block size-2.5 bg-gold opacity-45 align-[-1px]" />
          the 4 before
        </span>
        {bars.some((bar) => stateOf(bar) !== "read") && (
          <span>
            <span className={cn("mr-1.5 inline-block size-2.5 align-[-1px]", STRIPES_GOLD)} />
            not fully read
          </span>
        )}
      </div>
      <output className="mt-2 block min-h-5 font-mono text-xs text-grey">{readout}</output>
    </div>
  );
}
