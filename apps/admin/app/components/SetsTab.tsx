import type { SetStats } from "@form-at/data/set-stats";
import { Button, Label, Muted, TerminalRow } from "@form-at/ui";
import type { AdminDashboardStats } from "~/data/admin-stats";
import { fmtDuration } from "~/utils/fmt";
import { DashboardCard } from "./DashboardCard";
import { TrendChart } from "./TrendChart";

interface SetsTabProps {
  stats: AdminDashboardStats;
  // Picker buttons — live D1 (people.tsx's fetchSetsPageData) or the
  // SAMPLE_SETS fixture in sample-data mode, NEVER the build-time snapshot
  // (@form-at/data/sets). Admin is Access-gated and never runs offline, so
  // there's no offline-survival reason to read a copy that can lag live D1
  // by however long it's been since the snapshot was last refreshed — see
  // docs/PWA_PROGRESS.md's entry on that gap, which left 6 of 10 real sets with
  // no button here at all for a month and a half.
  sets: Array<{ id: string; artist: string }>;
  selectedSetId: string | undefined;
  selectedSetStats: SetStats | null;
  selectedSetLoading: boolean;
  onSelectSet: (id: string) => void;
}

// per_set_plays + clicks — both are already per-set-scoped (the picker here,
// and clicks.perSet below), a natural "drill into one set" tab.
//
// selectedSetId/selectedSetStats/selectedSetLoading are owned by
// EarlierCharts.tsx, NOT this component — switching to another tab and back
// must not lose the selection or re-trigger fetchSetStats, which it would if
// this state lived here and got unmounted with the tab.
export function SetsTab({
  stats,
  sets,
  selectedSetId,
  selectedSetStats,
  selectedSetLoading,
  onSelectSet,
}: SetsTabProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
      <DashboardCard>
        <Label className="mb-2 text-grey tracking-widest">{"// per_set_plays"}</Label>
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
          {sets.map((set) => (
            <Button
              key={set.id}
              variant="secondary"
              onClick={() => onSelectSet(set.id)}
              className={set.id === selectedSetId ? "text-white" : undefined}
            >
              {set.artist}
            </Button>
          ))}
        </div>
        {selectedSetLoading ? (
          <Muted>loading…</Muted>
        ) : selectedSetStats ? (
          <div className="space-y-1">
            <TerminalRow label="plays" value={String(selectedSetStats.playCount)} dimValue />
            <TerminalRow
              label="avg_engaged_listening"
              value={fmtDuration(selectedSetStats.avgSeconds)}
              dimValue
            />
          </div>
        ) : (
          <Muted>no plays yet for this set</Muted>
        )}
        {selectedSetStats && (
          <>
            <p className="mt-1 text-xs text-grey/70">
              a play counts from 20 seconds. avg_engaged_listening is cumulative playback per play:
              the time of the plays that count ÷ how many they are. Not the furthest position
              reached, so it can exceed the set's length for a listener who replays sections. Plays
              from before 2026-08-20 count each pause-to-pause segment as a play, so older sets read
              low.
            </p>
            <div className="mt-3">
              <Label className="mb-1 block text-xs text-grey">trend_60d</Label>
              <TrendChart data={selectedSetStats.weeklyPlays} />
            </div>
          </>
        )}
      </DashboardCard>

      <DashboardCard>
        <Label className="mb-2 text-grey tracking-widest">{"// clicks"}</Label>
        <div className="mb-4 space-y-1">
          <TerminalRow label="save_click" value={String(stats.clicks.saveClicks)} dimValue />
          <TerminalRow label="share_click" value={String(stats.clicks.shareClicks)} dimValue />
        </div>
        {stats.clicks.perSet.length > 0 && (
          <div className="space-y-1">
            {stats.clicks.perSet.map((set) => (
              <TerminalRow
                key={set.setId}
                label={`${set.setArtist} @ ${set.setTitle}`}
                value={`${set.saveClicks} save / ${set.shareClicks} share`}
              />
            ))}
          </div>
        )}
      </DashboardCard>
    </div>
  );
}
