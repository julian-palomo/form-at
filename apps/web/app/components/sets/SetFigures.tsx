import type { SetStats } from "@form-at/data/set-stats";
import type { MusicSet } from "@form-at/data/sets";
import { Label, TerminalRow } from "@form-at/ui";
import type { ReactNode } from "react";
import { useFigures } from "~/hooks/useFigures";
import { isSetStats } from "~/utils/figures";
import { asciiBar, countryFlag, fmtDate } from "~/utils/fmt";

function buildStatsRows(stats: SetStats): Array<[string, ReactNode]> {
  const rows: Array<[string, ReactNode]> = [["plays", `${stats.playCount}`]];
  if (stats.countryCount > 0)
    rows.push([
      "reach",
      `${stats.countryCount} ${stats.countryCount === 1 ? "country" : "countries"}`,
    ]);
  if (stats.topCountries.length > 0) {
    const upper = stats.topCountries.map((c) => c.toUpperCase());
    // Two-column layout (≥sm) is tighter, so we drop the country codes and
    // keep just the flag glyphs. Single-column mobile has room for both.
    const flagsWithCodes = upper
      .map((code) => {
        const flag = countryFlag(code);
        return flag ? `${flag} ${code}` : code;
      })
      .join("  ·  ");
    const flagsOnly = upper.map(countryFlag).filter(Boolean).join("  ·  ");
    rows.push([
      "top_countries",
      <>
        <span key="mobile" className="sm:hidden">
          {flagsWithCodes}
        </span>
        <span key="desktop" className="hidden sm:inline">
          {flagsOnly}
        </span>
      </>,
    ]);
  }
  return rows;
}

// Two-column block: track properties on the left (recording facts + historical
// anchors), broadcast metrics on the right (analytics + sparkline). Stacks on
// mobile, sits side-by-side on sm+. Its own component so that reading the
// figures again redraws nothing else on the page.
export function SetFigures({
  set,
  initial,
  status,
}: {
  set: MusicSet;
  initial: SetStats | null;
  status: ReactNode;
}) {
  const stats = useFigures(`/api/figures?set=${set.id}`, initial, isSetStats);
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-8 mt-8 mb-8">
      <div>
        <Label className="mb-2 text-grey tracking-widest">{"// properties"}</Label>
        <div className="space-y-1">
          {set.duration && <TerminalRow label="duration" value={set.duration} />}
          <TerminalRow label="status" value={status} />
          {stats?.firstPlay && (
            <TerminalRow label="first_signal" value={fmtDate(stats.firstPlay)} dimValue />
          )}
          {stats?.lastPlay && (
            <TerminalRow label="last_signal" value={fmtDate(stats.lastPlay)} dimValue />
          )}
        </div>
      </div>

      {stats && (
        <div>
          <Label className="mb-2 text-grey tracking-widest">{"// broadcast_metrics"}</Label>
          <div className="space-y-1">
            {buildStatsRows(stats).map(([label, value]) => (
              <TerminalRow key={label} label={label} value={value} dimValue />
            ))}
            <TerminalRow label="last_60d" value={asciiBar(stats.weeklyPlays)} dimValue />
          </div>
        </div>
      )}
    </div>
  );
}
