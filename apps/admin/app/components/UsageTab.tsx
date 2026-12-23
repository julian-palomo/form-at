import { Label, Muted, TerminalRow } from "@form-at/ui";
import { Await } from "@tanstack/react-router";
import { Suspense } from "react";
import type { AdminDashboardStats } from "~/data/admin-stats";
import { MIN_PAGELOADS_FOR_BOT_SHARE } from "~/data/cf-analytics";
import type { EdgeTraffic, RumVisits } from "~/data/cf-analytics";
import type { RumHistory } from "~/data/rum-history";
import { DashboardCard } from "./DashboardCard";
import { MilestoneLegend } from "./MilestoneLegend";
import { TrendChart } from "./TrendChart";
import { VisitsHistoryCard } from "./VisitsHistoryCard";

interface UsageTabProps {
  stats: AdminDashboardStats;
  /** Deferred — see people.tsx's loader. Read through <Await> so a slow
   *  Cloudflare API delays only the two places that show it. */
  edgeTraffic: Promise<EdgeTraffic | null>;
  /** Deferred, and fetched independently of edgeTraffic — see people.tsx. */
  rumVisits: Promise<RumVisits | null>;
  /** The archived series from D1 — deferred separately from `rumVisits` so a
   *  slow Cloudflare API can't delay a local database read, and vice versa. */
  rumHistory: Promise<RumHistory | null>;
}

// Sits beside edge_traffic so the two numbers can be compared directly: this
// one counts real browsers, that one counts every request at the edge. The gap
// between them IS the disclosure — the captions explain it, the pairing shows
// it.
function VisitsCard({ rum }: { rum: RumVisits | null }) {
  if (!rum) {
    return (
      <Muted className="block text-xs">
        couldn't read — the Cloudflare Analytics credentials are missing, the token lacks Account
        Analytics:Read (a different permission from the zone one edge_traffic uses), or the API
        didn't answer with the fields this needs. This is a failed read, NOT "zero visits": an empty
        window reports itself separately. Deliberately blank rather than 0. Run `pnpm -C apps/admin
        diagnose-visits` to see which.
      </Muted>
    );
  }
  if (rum.noDataInWindow) {
    // A successful read of an empty window. Saying "0 visits" flatly would be
    // true but misread as "nobody came"; saying "couldn't read" would be
    // false. This is neither — but this card, on its own, can't say WHY it's
    // empty: a live 7-day snapshot has no memory of whether that's new or
    // ongoing. An earlier version guessed "just started collecting, expected
    // to stay empty" — true when written, then silently false the moment a
    // real outage made it stay empty for a month for an unrelated reason.
    // Point at the archive card instead of guessing again.
    return (
      <Muted className="block text-xs">
        no visits recorded in the last {rum.windowDays}d — a successful read of an empty window, not
        a failure. This card can't tell you whether that's new or ongoing; the visits_history card
        below can, from its longer memory.
      </Muted>
    );
  }

  const pct = (n: number) => Math.round(n * 100);
  // Two different questions, deliberately answered by two different numbers:
  // `countsAreExact` asks "was ANY of this extrapolated?" (conservative, from
  // the coarsest row), while `sampleInterval` reports the effective factor
  // behind the total actually on screen.
  const countsAreExact = rum.countsAreExact;
  const chartIsHonest = countsAreExact || rum.intervalValid;
  const botsExcludedLabel =
    rum.totalPageloads >= MIN_PAGELOADS_FOR_BOT_SHARE
      ? `${rum.botPageloads} / ${rum.totalPageloads} (${pct(rum.botPageloads / rum.totalPageloads)}%)`
      : `${rum.botPageloads} / ${rum.totalPageloads}`;
  return (
    <>
      <div className="space-y-1">
        <TerminalRow label="visits" value={String(rum.visits)} dimValue />
        {rum.intervalValid && (
          <TerminalRow
            label={`${pct(rum.confidenceLevel)}% interval`}
            value={`${rum.visitsLower} – ${rum.visitsUpper}`}
            dimValue
          />
        )}
        <TerminalRow label="page_loads" value={String(rum.pageloads)} dimValue />
        {/* Counts, not a bare percentage: at a denominator of a dozen page
            loads "17%" swings to "8%" on one bot and reads far more precise
            than it is. The percentage joins in only above
            MIN_PAGELOADS_FOR_BOT_SHARE — its own floor, not notify_funnel's:
            same rule, very different scale. */}
        <TerminalRow label="bots_excluded" value={botsExcludedLabel} dimValue />
        <TerminalRow label="window" value={`${rum.windowDays}d`} dimValue />
      </div>
      {chartIsHonest ? (
        <div className="mt-3">
          <Label className="mb-1 block text-xs text-grey">since {rum.startDay}</Label>
          <TrendChart data={rum.weeklyVisits} startDay={rum.startDay} totalDays={rum.windowDays} />
        </div>
      ) : (
        // Reached only when the figures are EXTRAPOLATED and the interval is
        // degenerate. Exact (unsampled) counts always get a chart, however
        // small — smallness makes an interval meaningless, not a count wrong.
        <p className="mt-3 text-xs text-grey/70">
          no trend shown: these figures are extrapolated from a 1-in-
          {Math.round(rum.sampleInterval)} sample
          {rum.sampleSize === null ? "" : ` (${rum.sampleSize} sampled page loads)`}, and the
          confidence interval is too wide to be useful, so the day-to-day shape would be an artefact
          of which events happened to be sampled rather than of real traffic.
        </p>
      )}
      <p className="mt-3 text-xs text-grey/70">
        a visit is a page load arriving from a different site or a direct link — Cloudflare compares
        the referer against the hostname. Moving between pages here, or reloading, doesn't add one.
        Not sessions, and not people: Web Analytics stores no cookie or identifier, so it can't
        count distinct humans at all.
      </p>
      <p className="mt-1 text-xs text-grey/70">
        real browsers running the beacon, with Cloudflare's bot-flagged rows removed — which is why
        this is far below edge_traffic.{" "}
        {countsAreExact
          ? "Unsampled at this volume, so these are exact counts."
          : `Sampled 1-in-${Math.round(rum.sampleInterval)}, so these are estimates.`}
      </p>
      {rum.windowDays < rum.requestedWindowDays && (
        // Compared against what was REQUESTED (retention-clamped), not the
        // chart maximum — against the maximum this fires forever whenever
        // retention is under 60 days. States COVERAGE only: an earlier version
        // asserted "the beacon started collecting recently", which was simply
        // false (it had been collecting for months via edge injection) and is
        // not knowable from this data either way.
        <p className="mt-1 text-xs text-grey/70">
          {rum.daysWithData} {rum.daysWithData === 1 ? "day" : "days"} carry data, spread across the{" "}
          {rum.windowDays}d since {rum.startDay}, out of {rum.requestedWindowDays}d retained. Days
          with no rows aren't necessarily days with no traffic — Cloudflare's sampling drops
          low-volume days from wide windows — so this states coverage and claims no cause.
        </p>
      )}
    </>
  );
}

// The edge_traffic caption is not optional: without it, anyone comparing this
// to Cloudflare Web Analytics sees two wildly different numbers for what looks
// like the same thing and reasonably concludes one is broken. Full reasoning in
// cf-analytics.ts's header.
function EdgeTrafficCard({ edge }: { edge: EdgeTraffic | null }) {
  if (!edge) {
    return (
      <Muted className="block text-xs">
        no data — the Cloudflare Analytics credentials are missing, expired, or the API didn't
        answer. Deliberately blank rather than 0, which would read as "no traffic".
      </Muted>
    );
  }
  return (
    <>
      <div className="space-y-1">
        <TerminalRow label="requests" value={String(edge.requests)} dimValue />
        <TerminalRow label="page_views" value={String(edge.pageViews)} dimValue />
        <TerminalRow label="window" value={`${edge.windowDays}d`} dimValue />
      </div>
      <div className="mt-3">
        <Label className="mb-1 block text-xs text-grey">since {edge.startDay}</Label>
        {/* WEEKLY buckets, like every other trend — TrendChart derives its axis
            from length × bucketDays, so a daily series here would draw a
            413-day span labelled "60 weeks". */}
        <TrendChart
          data={edge.weeklyRequests}
          startDay={edge.startDay}
          totalDays={edge.windowDays}
        />
      </div>
      <p className="mt-3 text-xs text-grey/70">
        HTTP requests counted at Cloudflare's edge, including bots, crawlers and asset requests —
        not people, not sessions. Cloudflare Web Analytics counts real browsers running a beacon and
        excludes bots, so its numbers are much lower. Both are correct; they measure different
        things.
      </p>
      <p className="mt-1 text-xs text-grey/70">
        window is however far back Cloudflare retains this zone's data, read per-request — not a
        window we choose.
      </p>
      {!edge.boundaryKnown && (
        <p className="mt-1 text-xs text-grey/70">
          retention boundary couldn't be read this time, so the full window was requested — the days
          shown are still real returned days, but the cap wasn't confirmed.
        </p>
      )}
    </>
  );
}

// The landing tab (see people/EarlierCharts.tsx): a full-width `totals` summary first,
// then aggregate volume with no per-set dimension (that's the Sets tab) —
// edge_traffic and visits side by side, then app_launches, plays,
// calendar_adds.
//
// `totals` repeats numbers that also appear in growth's funnels. That's
// deliberate and safe: both read the same `admin-stats` computation, so they
// cannot drift — unlike duplicated prose.
//
// calendar_add_click carries no set_id/event_id (see trackableEvents.ts), so
// it's a bare total like app_launches rather than a per-entity breakdown
// that would need its own tab.
export function UsageTab({ stats, edgeTraffic, rumVisits, rumHistory }: UsageTabProps) {
  const listening = stats.listening;
  const avgPerPlayLabel =
    listening.avgMinutesPerPlay == null ? "—" : `${listening.avgMinutesPerPlay} min`;
  return (
    <>
      <MilestoneLegend />
      {/* Two columns above mobile, matching SetsTab. Three columns made each
          card too narrow for its TerminalRow label/value pairs. */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        {/* Full-width deliberately — this is the "how's it doing" summary the
          dashboard opens on, and a two-column split would break its rows into
          two scan paths. It stays a single column of label/value rows at every
          width, so 375px costs nothing. */}
        <DashboardCard className="md:col-span-2">
          <Label className="mb-2 text-grey tracking-widest">{"// totals"}</Label>
          <div className="space-y-1">
            {/* Same deferred promise as the edge_traffic card below, read in a
              second <Await>. The fallback is the same em-dash this row shows
              for a null result, so resolving causes no layout shift. */}
            <Suspense fallback={<TerminalRow label="edge_requests" value="—" dimValue />}>
              <Await promise={edgeTraffic}>
                {(edge) => (
                  <TerminalRow
                    label="edge_requests"
                    value={edge ? String(edge.requests) : "—"}
                    dimValue
                  />
                )}
              </Await>
            </Suspense>
            <Suspense fallback={<TerminalRow label="visits" value="—" dimValue />}>
              <Await promise={rumVisits}>
                {(rum) => (
                  <TerminalRow label="visits" value={rum ? String(rum.visits) : "—"} dimValue />
                )}
              </Await>
            </Suspense>
            <TerminalRow label="app_launches" value={String(stats.appLaunches.total)} dimValue />
            <TerminalRow label="plays" value={String(stats.plays.total)} dimValue />
            <TerminalRow
              label="installs_accepted"
              value={String(stats.installFunnel.accepted)}
              dimValue
            />
            <TerminalRow
              label="push_subscribers"
              value={String(stats.pushSubscribers.total)}
              dimValue
            />
            <TerminalRow label="calendar_adds" value={String(stats.calendarAdds.total)} dimValue />
            <TerminalRow label="save_clicks" value={String(stats.clicks.saveClicks)} dimValue />
            <TerminalRow label="share_clicks" value={String(stats.clicks.shareClicks)} dimValue />
          </div>
          <p className="mt-3 text-xs text-grey/70">
            installs_accepted and push_subscribers also appear inside growth's funnels — same
            numbers, same computation, shown here as bare totals and there in context.
          </p>
        </DashboardCard>
        {/* Label is `edge_traffic`, never "visitors" — see cf-analytics.ts. */}
        <DashboardCard>
          <Label className="mb-2 text-grey tracking-widest">{"// edge_traffic"}</Label>
          <Suspense fallback={<Muted className="block text-xs">reading…</Muted>}>
            <Await promise={edgeTraffic}>{(edge) => <EdgeTrafficCard edge={edge} />}</Await>
          </Suspense>
        </DashboardCard>

        <DashboardCard>
          <Label className="mb-2 text-grey tracking-widest">{"// visits"}</Label>
          <Suspense fallback={<Muted className="block text-xs">reading…</Muted>}>
            <Await promise={rumVisits}>{(rum) => <VisitsCard rum={rum} />}</Await>
          </Suspense>
        </DashboardCard>

        {/* Sits beside `visits` rather than merging with it: same metric, but one
          is a live read of the last 7 days and the other is the D1 archive.
          Two cards keep the provenance visible instead of hiding a seam. */}
        <DashboardCard>
          <Label className="mb-2 text-grey tracking-widest">{"// visits_history"}</Label>
          <Suspense fallback={<Muted className="block text-xs">reading…</Muted>}>
            <Await promise={rumHistory}>{(h) => <VisitsHistoryCard history={h} />}</Await>
          </Suspense>
        </DashboardCard>

        <DashboardCard>
          <Label className="mb-2 text-grey tracking-widest">{"// app_launches"}</Label>
          <div className="space-y-1">
            <TerminalRow label="total" value={String(stats.appLaunches.total)} dimValue />
          </div>
          <div className="mt-3">
            <Label className="mb-1 block text-xs text-grey">last_60d</Label>
            <TrendChart data={stats.appLaunches.weeklyTrend} />
          </div>
          {stats.eventsTrackingStartDay && (
            <p className="mt-3 text-xs text-grey/70">
              tracking since {stats.eventsTrackingStartDay} — the 60-day window shown is mostly
              not-yet-tracked, not "nothing happened".
            </p>
          )}
        </DashboardCard>

        <DashboardCard>
          <Label className="mb-2 text-grey tracking-widest">{"// plays"}</Label>
          <div className="space-y-1 mb-4">
            <TerminalRow label="total" value={String(stats.plays.total)} dimValue />
            <TerminalRow
              label="offline / online"
              value={`${stats.plays.offlineCount} / ${stats.plays.onlineCount}`}
              dimValue
            />
          </div>
          {stats.plays.excludedCount > 0 && (
            <p className="mt-1 mb-4 text-xs text-grey/70">
              {stats.plays.excludedCount} of {stats.plays.total} plays predate offline tracking
              (added 2026-07-08) and are excluded from this ratio.
            </p>
          )}
          <div className="mb-4">
            <Label className="mb-1 block text-xs text-grey">last_60d</Label>
            {/* Total plays only — see PlayStats.weeklyTrend for why this isn't
              split by offline/online. No "tracking since" caption: plays
              predate the 60-day window, unlike the events table. */}
            <TrendChart data={stats.plays.weeklyTrend} />
          </div>
          {stats.plays.topSets.length > 0 && (
            <div className="space-y-1">
              {stats.plays.topSets.map((set) => (
                <TerminalRow
                  key={set.setId}
                  label={`${set.setArtist} @ ${set.setTitle}`}
                  value={String(set.playCount)}
                />
              ))}
            </div>
          )}
        </DashboardCard>

        <DashboardCard>
          <Label className="mb-2 text-grey tracking-widest">{"// listening"}</Label>
          <div className="space-y-1">
            <TerminalRow label="total" value={`${listening.totalMinutes} min`} dimValue />
            <TerminalRow label="avg_per_play" value={avgPerPlayLabel} dimValue />
          </div>
          <p className="mt-1 text-xs text-grey/70">
            minutes actually played, summed over every stored segment. a play counts from 20
            seconds, and avg_per_play divides the time of those by how many they are: cumulative, so
            a replayed section counts twice and it can run past a set's length. plays from before
            2026-08-20 each count every segment as a play, so older sets read low.
          </p>
          <div className="mt-3 mb-4">
            <Label className="mb-1 block text-xs text-grey">minutes_60d</Label>
            <TrendChart data={listening.weeklyMinutes} />
          </div>
          {listening.perSet.length > 0 && (
            <div className="space-y-1">
              <Label className="mb-1 block text-xs text-grey">per_set (min · per play)</Label>
              {listening.perSet.map((set) => (
                <TerminalRow
                  key={set.setId}
                  label={`${set.setArtist} @ ${set.setTitle}`}
                  value={
                    set.avgMinutesPerPlay == null
                      ? `${set.minutes}`
                      : `${set.minutes} · ${set.avgMinutesPerPlay}`
                  }
                  dimValue
                />
              ))}
            </div>
          )}
        </DashboardCard>

        <DashboardCard>
          <Label className="mb-2 text-grey tracking-widest">{"// calendar_adds"}</Label>
          <div className="space-y-1">
            <TerminalRow label="total" value={String(stats.calendarAdds.total)} dimValue />
          </div>
          <p className="mt-1 text-xs text-grey/70">
            counts AddToCalendarButton clicks merged across all three destinations (google, outlook,
            .ics) — not split by which one was chosen.
          </p>
          {stats.calendarAdds.total === 0 && (
            <Muted className="mt-1 block text-xs">
              nothing recorded yet — this event type was only just added
            </Muted>
          )}
        </DashboardCard>
      </div>
    </>
  );
}
