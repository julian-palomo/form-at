import { type SetStats, fetchSetStats } from "@form-at/data/set-stats";
import { useEffect, useState } from "react";
import { type DashboardTabId, DashboardTabs } from "~/components/DashboardTabs";
import { GrowthTab } from "~/components/GrowthTab";
import { MilestonesContext } from "~/components/MilestonesContext";
import { SetsTab } from "~/components/SetsTab";
import { UsageTab } from "~/components/UsageTab";
import type { AdminDashboardStats } from "~/data/admin-stats";
import type { EdgeTraffic, RumVisits } from "~/data/cf-analytics";
import type { RumHistory } from "~/data/rum-history";
import { SAMPLE_SETS, SAMPLE_SET_STATS } from "~/data/sample-stats";

interface EarlierChartsProps {
  /** Null where the analytics database isn't reachable. */
  stats: AdminDashboardStats | null;
  /** The sets the per-set picker offers, from live D1. */
  sets: Array<{ id: string; artist: string }>;
  edgeTraffic: Promise<EdgeTraffic | null>;
  rumVisits: Promise<RumVisits | null>;
  rumHistory: Promise<RumHistory | null>;
}

// The People page's earlier charts: three tabs (usage, growth, sets) of trend
// charts and funnels, shown behind the page's fold. Owns tab selection and
// the per-set-picker state; each tab's own content lives in
// GrowthTab/UsageTab/SetsTab (~/components/).
export function EarlierCharts({
  stats,
  sets,
  edgeTraffic,
  rumVisits,
  rumHistory,
}: EarlierChartsProps) {
  // `usage` is the landing tab — the headline totals answer "how is it doing?"
  // in one glance. Growth's funnels and Sets' per-set detail are follow-up
  // questions.
  const [activeTab, setActiveTab] = useState<DashboardTabId>("usage");

  // Sample-data mode substitutes the fixture list for the same reason
  // selectedSetStats does below: fetchSetsPageData returns an empty list
  // with no D1 binding, and the picker needs SOMETHING to show in that
  // mode (local dev, Playwright e2e) rather than rendering no buttons at all.
  const pickerSets = stats?.isSampleData ? SAMPLE_SETS : sets;

  // Reuses fetchSetStats from @form-at/data (the same createServerFn
  // /sets/$setId calls in apps/web) rather than duplicating its query shape.
  // Called from a client effect, not a route loader, so changing the set picker
  // re-fetches only THAT set's stats instead of all five dashboard-wide
  // aggregates the loader already ran.
  //
  // This state must stay HERE, not inside SetsTab: SetsTab only renders while
  // activeTab === "sets", so owning it there would unmount it on a tab switch,
  // losing the selection and re-firing fetchSetStats on return.
  const topSetId = stats?.plays.topSets[0]?.setId;
  const [selectedSetId, setSelectedSetId] = useState<string | undefined>(
    topSetId ?? pickerSets[0]?.id,
  );
  const [selectedSetStats, setSelectedSetStats] = useState<SetStats | null>(null);
  const [selectedSetLoading, setSelectedSetLoading] = useState(false);

  useEffect(() => {
    if (!selectedSetId || !stats) return;

    // Sample-data mode substitutes the fixture keyed by set ID instead of
    // calling the real fetchSetStats — that function is shared with
    // apps/web's public /sets/$setId page, so it can't gate on
    // hasCloudflareEnv itself without affecting that page too. Deciding
    // fixture-vs-real HERE, off the already-loaded stats.isSampleData flag,
    // keeps the fixture entirely inside apps/admin.
    if (stats.isSampleData) {
      setSelectedSetStats(SAMPLE_SET_STATS[selectedSetId] ?? null);
      return;
    }

    let cancelled = false;
    setSelectedSetLoading(true);
    fetchSetStats({ data: selectedSetId })
      .then((result) => {
        if (!cancelled) setSelectedSetStats(result);
      })
      .catch(() => {
        if (!cancelled) setSelectedSetStats(null);
      })
      .finally(() => {
        if (!cancelled) setSelectedSetLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSetId, stats]);

  if (!stats) {
    return (
      <p className="t-body sm:t-body-md text-grey">
        No data available — the analytics database isn't reachable from this environment.
      </p>
    );
  }
  return (
    <MilestonesContext.Provider value={stats.milestones}>
      <DashboardTabs active={activeTab} onChange={setActiveTab} />
      {activeTab === "growth" && <GrowthTab stats={stats} />}
      {activeTab === "usage" && (
        <UsageTab
          stats={stats}
          edgeTraffic={edgeTraffic}
          rumVisits={rumVisits}
          rumHistory={rumHistory}
        />
      )}
      {activeTab === "sets" && (
        <SetsTab
          stats={stats}
          sets={pickerSets}
          selectedSetId={selectedSetId}
          selectedSetStats={selectedSetStats}
          selectedSetLoading={selectedSetLoading}
          onSelectSet={setSelectedSetId}
        />
      )}
    </MilestonesContext.Provider>
  );
}
