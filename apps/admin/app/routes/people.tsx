// The People section: three questions about installing, push and coming
// back, and the earlier charts behind a fold. Read-only aggregates;
// why there is no in-app authentication here: routes/dashboard.tsx's header.
import { createFileRoute, defer } from "@tanstack/react-router";
import { EarlierCharts } from "~/components/people/EarlierCharts";
import { PeoplePage } from "~/components/people/PeoplePage";
import {
  fetchAdminDashboardStats,
  fetchEdgeTrafficStats,
  fetchRumVisitStats,
} from "~/data/admin-stats";
import { fetchPeople } from "~/data/people";
import { fetchRumHistory } from "~/data/rum-history";
import { fetchSetsPageData } from "~/data/sets-admin";

export const Route = createFileRoute("/people")({
  // The earlier charts' data loads with the page, fold open or not: the fold
  // then opens at once, at the cost of their queries running on every visit.
  //
  // `stats` is awaited directly, not deferred: it is everything the earlier
  // charts draw from, so there is nothing to show before it.
  //
  // `edgeTraffic` IS deferred: it's the page's only network call (Cloudflare's
  // GraphQL API, up to an 8s timeout), and an un-awaited promise lets the
  // page render while just that one card resolves. The `.catch` degrades a
  // rejection to the designed `null` — without it a failure here would reject
  // the loader and take out the page it's meant to stay out of.
  loader: async () => {
    // The questions stand apart from the earlier charts: if their read fails
    // as a whole, the fold must still load. Started here so it runs beside
    // the earlier charts' reads, not before them.
    const people = fetchPeople().catch(() => null);
    return {
      stats: await fetchAdminDashboardStats(),
      // Awaited directly, not deferred — SetsTab's picker needs this list to
      // render its buttons at all, not as a supplementary card, so there's no
      // meaningful "show the tab before this resolves" state to defer into.
      // Live D1 (same read the admin sets-management page uses), never the
      // build-time snapshot: admin is Access-gated and never runs offline, so
      // a copy that can lag D1 by however long since it was last refreshed has
      // no upside here. Degrades to empty on no D1 binding, same as `stats`.
      setsPageData: await fetchSetsPageData(),
      edgeTraffic: defer(fetchEdgeTrafficStats().catch(() => null)),
      // Independent of edgeTraffic: different scope, different token permission,
      // so one failing must not blank the other.
      rumVisits: defer(fetchRumVisitStats().catch(() => null)),
      // Deferred independently again: this is a local D1 read, so it shouldn't
      // wait behind the Cloudflare API calls, nor they behind it.
      rumHistory: defer(fetchRumHistory().catch(() => null)),
      people: await people,
    };
  },
  head: () => ({ meta: [{ title: "People · Form:at Admin" }] }),
  component: People,
});

function People() {
  const { people, stats, setsPageData, edgeTraffic, rumVisits, rumHistory } = Route.useLoaderData();
  return (
    <PeoplePage people={people}>
      <EarlierCharts
        stats={stats}
        sets={setsPageData.sets}
        edgeTraffic={edgeTraffic}
        rumVisits={rumVisits}
        rumHistory={rumHistory}
      />
    </PeoplePage>
  );
}
