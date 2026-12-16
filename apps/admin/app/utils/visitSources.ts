// How the Overview reads `visit_sources`: which stretch of time it covers,
// what each arrival is called, and the line that sums the list up. An arrival
// is one stored row, robots included, so these counts are a guide and never
// add up to the visits.
import { REF_TAGS } from "@form-at/data/refTags";
import { type Part, plain, strong } from "~/utils/overviewSentences";
import type { Period } from "~/utils/period";

const WEEK_MS = 7 * 86_400_000;
/** Sources listed by name before the rest are summed as "Other". */
const SOURCES_NAMED = 6;
const OTHER = "Other";

/**
 * `whole`: the last four weeks. `since`: from the first stored arrival to the
 * end of the period, at least one whole week. `soFar`: no whole week of the
 * period has been counted, so everything stored up to now.
 */
export type SourcesKind = "whole" | "since" | "soFar";

export type SourceCount = { label: string; count: number };

export function sourcesWindow(
  period: Pick<Period, "midMs" | "endMs">,
  firstArrivalMs: number | null,
  nowMs: number,
): { fromMs: number; toMs: number; kind: SourcesKind } {
  if (firstArrivalMs === null) return { fromMs: nowMs, toMs: nowMs, kind: "soFar" };
  if (firstArrivalMs <= period.midMs) {
    return { fromMs: period.midMs, toMs: period.endMs, kind: "whole" };
  }
  if (firstArrivalMs <= period.endMs - WEEK_MS) {
    return { fromMs: firstArrivalMs, toMs: period.endMs, kind: "since" };
  }
  return { fromMs: firstArrivalMs, toMs: nowMs, kind: "soFar" };
}

const LABEL_BY_TAG: ReadonlyMap<string, string> = new Map(
  REF_TAGS.map((entry) => [entry.tag, entry.label]),
);

/** An arrival's name: its tag's label, else the host that linked it, else Direct. */
export function sourceName(ref: string | null, host: string | null): string {
  if (ref) return LABEL_BY_TAG.get(ref) ?? ref;
  if (host) return host.replace(/^www\./, "");
  return "Direct";
}

/** The sources by name, most arrivals first: six of them, then the rest as "Other". */
export function toSourceList(
  rows: { ref: string | null; referrer_host: string | null; n: number }[],
): SourceCount[] {
  const byName = new Map<string, number>();
  for (const row of rows) {
    const name = sourceName(row.ref, row.referrer_host);
    byName.set(name, (byName.get(name) ?? 0) + row.n);
  }
  const sorted = [...byName]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
  const rest = sorted.slice(SOURCES_NAMED).reduce((total, source) => total + source.count, 0);
  return [...sorted.slice(0, SOURCES_NAMED), ...(rest > 0 ? [{ label: OTHER, count: rest }] : [])];
}

export function sourcesLine(
  visitSources: { sources: SourceCount[]; kind: SourcesKind } | null,
): Part[] {
  if (!visitSources) return [plain("Where arrivals come from couldn't be read just now.")];
  const { sources, kind } = visitSources;
  if (sources.length === 0) {
    return [plain(kind === "soFar" ? "No arrivals counted yet." : "No arrivals in this time.")];
  }
  const [first, second] = sources.filter((source) => source.label !== OTHER);
  if (!first) return [];
  if (!second) {
    const lead = kind === "soFar" ? "Every arrival so far is " : "Every arrival is ";
    return [plain(lead), strong(first.label), plain(".")];
  }
  return [
    plain("Most arrivals come from "),
    strong(first.label),
    plain(", then "),
    strong(second.label),
    plain("."),
  ];
}
