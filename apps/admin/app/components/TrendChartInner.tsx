import { Muted } from "@form-at/ui";
import { colors } from "@form-at/ui/tokens";
import { AxisBottom, AxisLeft } from "@visx/axis";
import { Group } from "@visx/group";
import { ParentSize } from "@visx/responsive";
import { scaleBand, scaleLinear } from "@visx/scale";
import { TooltipWithBounds, useTooltip } from "@visx/tooltip";
import { useMemo } from "react";
import { niceIntegerTicks } from "~/utils/chartTicks";
import type { MarkerPosition, MilestoneKind } from "~/utils/milestones";
import { bucketStartDates } from "~/utils/trendDates";

interface TrendChartInnerProps {
  /** `null` = not observed, drawn as a shaded gap. See TrendChart.tsx's prop doc. */
  data: (number | null)[];
  bucketDays: number;
  /** Milestone lines, already placed (markerPositions). */
  markers?: MarkerPosition[];
}

// The launch, the event and its on-sale day stand out; pushes and uploads are context. White,
// not gold: a gold line vanishes against the gold bars it crosses.
const MARKER_STYLE: Record<MilestoneKind, { stroke: string; dash?: string }> = {
  launch: { stroke: "#ffffff" },
  event: { stroke: "#ffffff", dash: "4 3" },
  sale: { stroke: "#ffffff", dash: "8 3" },
  push: { stroke: colors.grey, dash: "2 3" },
  upload: { stroke: colors.grey, dash: "1 2" },
};

// Exported so tests can assert the container's explicit height matches this
// constant directly, rather than duplicating the magic number and risking
// drift (see TrendChart.test.tsx).
export const HEIGHT = 140;
const MARGIN = { top: 8, right: 8, bottom: 28, left: 32 };

const shortDateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

// The real visx implementation — dynamically imported by TrendChart.tsx so
// this module (and all of visx) never lands in the SSR bundle. One <rect>
// per weekly bucket rather than a line/area: 9 discrete points don't
// genuinely interpolate between each other, and discrete bars make
// per-bucket hover trivial (no nearest-point math). Mirrors the ASCII-bar
// convention apps/web's public set-detail page already uses for the same
// shape of data (apps/web/app/utils/fmt.ts's asciiBar) — same idea, real
// rendering, no shared code between the two apps.
export function TrendChartInner({ data, bucketDays, markers = [] }: TrendChartInnerProps) {
  const dates = useMemo(() => bucketStartDates(data.length, bucketDays), [data.length, bucketDays]);
  // Unobserved buckets are excluded from every summary figure — a gap must not
  // drag the peak or the scale toward zero as though it were a low reading.
  const observed = data.filter((v): v is number => v !== null);
  const maxValue = Math.max(1, ...observed);
  const latest = observed.at(-1) ?? 0;
  const peak = Math.max(0, ...observed);
  const gapCount = data.length - observed.length;
  // Distinct from the empty-array case below: real buckets exist, every one
  // is genuinely 0. The chart frame stays (a tracked window where nothing
  // happened is a different fact from "never tracked"), but a bare axis
  // frame with no bars reads as broken next to a nonzero total elsewhere on
  // the card — this note makes the flatness read as deliberate.
  const isAllZero = observed.length > 0 && observed.every((value) => value === 0);

  const { tooltipData, tooltipLeft, tooltipTop, tooltipOpen, showTooltip, hideTooltip } =
    useTooltip<{
      value: number | null;
      date: Date;
    }>();

  // Empty and all-zero are different facts, rendered differently:
  //   - empty (data.length === 0): nothing was ever fetched for this
  //     window — an axis frame with zero ticks would just look broken, so
  //     this says so explicitly instead of drawing a near-blank chart.
  //   - all-zero (every bucket is 0): a real 60-day window WAS tracked and
  //     genuinely nothing happened — the chart frame (axes + a flat
  //     baseline) is the honest rendering, not a "no data" message that
  //     would misrepresent "tracked, flat" as "untracked".
  // Both keep the same fixed HEIGHT so switching between charts with and
  // without data doesn't reflow the page.
  if (data.length === 0) {
    return (
      <div data-testid="trend-chart" style={{ height: HEIGHT }} className="flex items-center">
        <Muted>no data in this window</Muted>
      </div>
    );
  }

  return (
    // Explicit height, not left to flow from HEIGHT via the SVG alone —
    // @visx/responsive's ParentSize sizes its own wrapper div to
    // `height: 100%`, which resolves to 0 against a height:auto ancestor.
    // That doesn't shrink the SVG itself (its `height` attribute below is
    // the hardcoded HEIGHT constant, unaffected), but a 0-height ancestor
    // still collapses to zero space in normal document flow, so later
    // siblings (the next TerminalRow, the next chart) get positioned as if
    // this chart weren't there — painting over it. The chart was never
    // actually missing; it was rendering correctly underneath whatever
    // came after it. Confirmed via a real browser: the <rect> bars had
    // correct, non-zero, data-derived dimensions the whole time — this is
    // a layout bug, not a data or lazy-loading one.
    <div data-testid="trend-chart" className="relative" style={{ height: HEIGHT }}>
      <ParentSize>
        {({ width }) => {
          const innerWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
          const innerHeight = HEIGHT - MARGIN.top - MARGIN.bottom;

          const xScale = scaleBand<number>({
            domain: data.map((_, i) => i),
            range: [0, innerWidth],
            padding: 0.3,
          });
          const yScale = scaleLinear<number>({
            domain: [0, maxValue],
            range: [innerHeight, 0],
          });

          return (
            <svg width={width} height={HEIGHT} aria-hidden="true">
              <Group top={MARGIN.top} left={MARGIN.left}>
                {data.map((value, i) => {
                  const date = dates[i] ?? new Date();
                  const barWidth = xScale.bandwidth();
                  const barX = xScale(i) ?? 0;
                  // null = not observed. Drawn as a faint full-height band
                  // rather than a bar, because a zero-height bar is visually
                  // identical to a real 0 — and conflating "nobody looked" with
                  // "nobody visited" is the whole thing this chart must not do.
                  // Shaded in grey, never the data colour, so it can't be read
                  // as a tall value.
                  if (value === null) {
                    return (
                      <rect
                        key={date.getTime()}
                        data-testid="chart-gap"
                        x={barX}
                        y={0}
                        width={barWidth}
                        height={innerHeight}
                        fill={colors.grey}
                        opacity={0.12}
                        onPointerEnter={() =>
                          showTooltip({
                            tooltipData: { value: null, date },
                            tooltipLeft: barX + barWidth / 2,
                            tooltipTop: 0,
                          })
                        }
                        onPointerLeave={hideTooltip}
                      />
                    );
                  }
                  const barHeight = innerHeight - yScale(value);
                  const barY = innerHeight - barHeight;
                  return (
                    <rect
                      key={date.getTime()}
                      data-testid="chart-bar"
                      x={barX}
                      y={barY}
                      width={barWidth}
                      height={Math.max(0, barHeight)}
                      className="transition-colors"
                      fill={tooltipData?.date === date ? colors.purple : colors.gold}
                      onPointerEnter={() =>
                        showTooltip({
                          tooltipData: { value, date },
                          tooltipLeft: barX + barWidth / 2,
                          tooltipTop: barY,
                        })
                      }
                      onPointerLeave={hideTooltip}
                    />
                  );
                })}
                {markers.map(({ milestone, bucket, fraction }) => {
                  const x = (xScale(bucket) ?? 0) + fraction * xScale.bandwidth();
                  const style = MARKER_STYLE[milestone.kind];
                  return (
                    <line
                      key={`${milestone.date}-${milestone.kind}-${milestone.label}`}
                      data-testid="chart-marker"
                      data-kind={milestone.kind}
                      x1={x}
                      x2={x}
                      y1={0}
                      y2={innerHeight}
                      stroke={style.stroke}
                      strokeWidth={1.5}
                      strokeDasharray={style.dash}
                    >
                      <title>{`${milestone.date} · ${milestone.label}`}</title>
                    </line>
                  );
                })}
                <AxisBottom
                  top={innerHeight}
                  scale={xScale}
                  numTicks={Math.min(data.length, 5)}
                  tickFormat={(i) => shortDateFormat.format(dates[i as number] ?? new Date())}
                  stroke={colors.grey}
                  tickStroke={colors.grey}
                  tickLabelProps={() => ({
                    fill: colors.grey,
                    fontSize: 10,
                    fontFamily: "var(--font-mono)",
                    textAnchor: "middle",
                  })}
                />
                <AxisLeft
                  scale={yScale}
                  tickValues={niceIntegerTicks(maxValue)}
                  tickFormat={(v) => String(v)}
                  stroke={colors.grey}
                  tickStroke={colors.grey}
                  tickLabelProps={() => ({
                    fill: colors.grey,
                    fontSize: 10,
                    fontFamily: "var(--font-mono)",
                    textAnchor: "end",
                    dx: -4,
                    dy: 3,
                  })}
                />
              </Group>
            </svg>
          );
        }}
      </ParentSize>
      {tooltipOpen && tooltipData && (
        <TooltipWithBounds
          unstyled
          top={tooltipTop}
          left={tooltipLeft}
          className="bg-black border border-grey/30 text-white font-mono text-xs px-2 py-1 pointer-events-none"
        >
          {tooltipData.value === null ? "not captured" : tooltipData.value} ·{" "}
          {shortDateFormat.format(tooltipData.date)}
        </TooltipWithBounds>
      )}
      {/* Canvas/SVG bars carry no information for screen readers — this
          mirrors the same figures in text so the data exists in the
          accessibility tree either way. */}
      {/* The unit follows `bucketDays` — it used to be hardcoded "weeks", which
          read as "30 weeks" on the daily history chart. Gaps are named rather
          than folded into the count, since "28 days" over a series that only
          observed 4 of them would overstate what's known. */}
      <p className="sr-only">
        {data.length} {bucketDays === 1 ? "days" : "weeks"}, latest {latest}, peak {peak}
        {gapCount > 0 ? `, ${gapCount} not captured` : ""}
        {markers.length > 0
          ? `; marked: ${markers.map((m) => `${m.milestone.date} ${m.milestone.label}`).join(", ")}`
          : ""}
      </p>
      {isAllZero && <Muted className="text-xs -mt-1">no activity in this window</Muted>}
    </div>
  );
}
