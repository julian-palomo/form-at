import type { SetStats } from "@form-at/data/set-stats";
import type { AdminDashboardStats } from "./admin-stats";
import type { EdgeTraffic, RumVisits } from "./cf-analytics";
import type { RumHistory } from "./rum-history";

// Substituted by `fetchRumHistory` when there's no Cloudflare env.
//
// Modelled on the REAL archive after its first capture (2026-08-11), including
// its awkward shapes rather than an idealised run: only 4 of the 7 covered days
// carry rows, one day is bot-only, and the counts are single digits. It also
// includes a deliberate UNCOVERED stretch before the archive started, so local
// dev and e2e exercise the gap rendering — the case that matters most, since a
// gap silently drawn as zero is the failure this card exists to prevent.
const SAMPLE_HISTORY_DAYS: RumHistory["days"] = [
  // Never captured — the archiver didn't exist yet.
  { day: "2026-08-02", visits: null, pageLoads: null, botPageLoads: null },
  { day: "2026-08-03", visits: null, pageLoads: null, botPageLoads: null },
  { day: "2026-08-04", visits: null, pageLoads: null, botPageLoads: null },
  // Covered from here. 08-05 and 08-06 were observed and genuinely had nothing.
  { day: "2026-08-05", visits: 0, pageLoads: 0, botPageLoads: 0 },
  { day: "2026-08-06", visits: 0, pageLoads: 0, botPageLoads: 0 },
  { day: "2026-08-07", visits: 4, pageLoads: 10, botPageLoads: 0 },
  { day: "2026-08-08", visits: 6, pageLoads: 12, botPageLoads: 0 },
  // Bot-only day: a crawler was the sole page load.
  { day: "2026-08-09", visits: 0, pageLoads: 0, botPageLoads: 1 },
  { day: "2026-08-10", visits: 1, pageLoads: 1, botPageLoads: 0 },
  { day: "2026-08-11", visits: 0, pageLoads: 0, botPageLoads: 0 },
];

export const SAMPLE_RUM_HISTORY: RumHistory = {
  days: SAMPLE_HISTORY_DAYS,
  coverageStart: "2026-08-05",
  coverageEnd: "2026-08-11",
  // Healthy on both signals — the ordinary state. The two stall cases (cron
  // stopped; cron firing but every read failing) are covered by unit tests
  // rather than made permanently visible in local dev.
  //
  // Computed relative to whenever this module loads, NOT a hardcoded past
  // date — VisitsHistoryCard.tsx's staleness check is `Date.now() - at`, so
  // a fixed timestamp here silently crosses ARCHIVE_STALE_AFTER_DAYS
  // (RUM_UNSAMPLED_DAYS + 1 = 8 days) as real calendar time passes, with no
  // code change involved. Confirmed happening: a prior version hardcoded
  // 2026-08-11, which read as "healthy" for a week and then started failing
  // dashboard.spec.ts's "reports both staleness signals" e2e test on day 8 —
  // in CI, on an unrelated PR, 8 days after that date was written. "2 hours
  // ago" from whenever the test actually runs can't go stale this way.
  lastRunAt: Date.now() - 2 * 60 * 60 * 1000,
  lastSuccessAt: Date.now() - 2 * 60 * 60 * 1000,
  // 0, not a healthy-looking number: the sample's own recent runs found real
  // visits (totalVisits below), so a real fixture value here is 0 anyway —
  // matching reality rather than picking an arbitrary "safe" placeholder.
  consecutiveEmptySuccessfulRuns: 0,
  daysCovered: 7,
  daysUncovered: 3,
  totalVisits: 11,
  isSampleData: true,
};

// Substituted by `fetchRumVisitStats` when there's no Cloudflare env.
//
// Modelled on the real 7-day shape: unsampled, exact counts, degenerate
// interval. That combination is the ORDINARY state at this volume, so the
// fixture exercises it rather than an idealised one — chart renders, bounds
// suppressed. Visits far below edge requests, with a real bot share, because
// that gap is the whole reason both cards exist. The sampled path is covered by
// unit tests instead of being made permanently visible in local dev.
export const SAMPLE_RUM_VISITS: RumVisits = {
  visits: 41,
  visitsLower: 41,
  visitsUpper: 41,
  // Degenerate bounds and no usable interval — the ordinary state at this
  // volume. The chart still renders, because unsampled counts are exact.
  intervalValid: false,
  sampleInterval: 1,
  countsAreExact: true,
  confidenceLevel: 0.95,
  sampleSize: 41,
  pageloads: 96,
  botPageloads: 7,
  totalPageloads: 103,
  weeklyVisits: [41],
  noDataInWindow: false,
  daysWithData: 7,
  requestedWindowDays: 7,
  windowDays: 7,
  startDay: "2026-08-04",
  endDay: "2026-08-10",
};

// Substituted by `fetchEdgeTrafficStats` when there's no Cloudflare env, so
// local dev and e2e render the populated edge_traffic card rather than only its
// empty state.
//
// A 30-day window rather than 60, on purpose: it exercises the
// retention-clamped path (the card must report the window it actually got, not
// the one it asked for) and keeps the fixture honest about Cloudflare
// retention, not our choice, deciding the width.
export const SAMPLE_EDGE_TRAFFIC: EdgeTraffic = {
  requests: 18_432,
  pageViews: 4109,
  // WEEKLY buckets — 30 days ÷ 7 = 5 (four full weeks + a 2-day tail), which is
  // what a 30-day window really produces. A 30-length daily array here would
  // reproduce the bug this fixture is meant to catch.
  weeklyRequests: [4155, 4547, 4434, 4410, 886],
  windowDays: 30,
  startDay: "2026-07-09",
  boundaryKnown: true,
};

// Hand-written fixture, NOT a dump of real D1 tables — values are invented
// at this project's actual scale (tens, not thousands) and deliberately
// include shapes real data doesn't currently have, to stress rendering the
// happy path wouldn't exercise:
//   - installFunnel.dismissedTrend: an EMPTY array (0 buckets)
//   - appLaunches.weeklyTrend: an ALL-ZERO trend (9 zero buckets)
//   - pushSubscribers.weeklyGrowth: a large spike (15) next to single digits
//   - set-002-brandon-lee-vear's weeklyPlays: also empty, for a second
//     independent stress case in the per-set chart
// installToPushConversion.ratio intentionally exceeds 100% (17 push
// subscribers ÷ 9 install-accepted) — a real, if confusing-looking,
// consequence of the two aggregates having no shared key (see
// InstallToPushConversion's doc comment in admin-stats.ts); the fixture
// demonstrates the exact caveat the honesty caption warns about instead of
// hiding it behind a tidier invented number.
export const SAMPLE_ADMIN_DASHBOARD_STATS: AdminDashboardStats = {
  installFunnel: {
    shown: 24,
    instructionsShown: 11,
    accepted: 9,
    dismissed: 6,
    conversionRate: 9 / 24,
    shownTrend: [1, 2, 2, 3, 3, 4, 4, 5, 3],
    instructionsShownTrend: [0, 0, 0, 0, 0, 0, 2, 4, 5],
    acceptedTrend: [0, 1, 1, 1, 2, 1, 2, 2, 1],
    dismissedTrend: [],
  },
  appLaunches: {
    total: 63,
    weeklyTrend: [0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  plays: {
    total: 41,
    offlineCount: 12,
    onlineCount: 25,
    excludedCount: 4,
    // A real-looking rising trend — plays are the one metric with history
    // longer than the window, so unlike appLaunches this is deliberately NOT
    // all zeros.
    weeklyTrend: [2, 3, 5, 4, 6, 5, 7, 6, 3],
    topSets: [
      { setId: "set-002-hubey", setTitle: "Form:at 002", setArtist: "hubey", playCount: 18 },
      { setId: "set-002-til", setTitle: "Form:at 002", setArtist: "t.i.l.", playCount: 12 },
      {
        setId: "set-002-brandon-lee-vear",
        setTitle: "Form:at 002",
        setArtist: "Brandon Lee Vear",
        playCount: 7,
      },
      {
        setId: "set-002-julz-lever",
        setTitle: "Form:at 002",
        setArtist: "Julz Lever",
        playCount: 4,
      },
    ],
  },
  pushSubscribers: {
    total: 17,
    standaloneCount: 17,
    tabCount: 0,
    weeklyGrowth: [1, 0, 1, 2, 15, 1, 0, 2, 1],
  },
  clicks: {
    saveClicks: 22,
    shareClicks: 8,
    perSet: [
      {
        setId: "set-002-hubey",
        setTitle: "Form:at 002",
        setArtist: "hubey",
        saveClicks: 9,
        shareClicks: 3,
      },
      {
        setId: "set-002-til",
        setTitle: "Form:at 002",
        setArtist: "t.i.l.",
        saveClicks: 7,
        shareClicks: 2,
      },
      {
        setId: "set-002-brandon-lee-vear",
        setTitle: "Form:at 002",
        setArtist: "Brandon Lee Vear",
        saveClicks: 4,
        shareClicks: 2,
      },
      {
        setId: "set-002-julz-lever",
        setTitle: "Form:at 002",
        setArtist: "Julz Lever",
        saveClicks: 2,
        shareClicks: 1,
      },
    ],
  },
  notifyFunnel: {
    // Above MIN_SAMPLE_FOR_RATE so acceptedRate renders as a real number
    // during a local visual pass — the suppressed (below-threshold) case is
    // covered by admin-stats.test.ts, not this fixture.
    promptShown: 30,
    installNudgeShown: 45,
    accepted: 12,
    declined: 18,
    acceptedRate: 12 / 30,
  },
  storyFunnel: {
    // shareClicks matches clicks.shareClicks above: both count share_click.
    // Story activity only in the last two buckets, the shape a launch gives:
    // weeks of zeros, then a start.
    shareClicks: 8,
    createTaps: 5,
    installGateShown: 2,
    created: 3,
    shared: 2,
    linkOpens: 4,
    tapRate: 5 / 8,
    gateRate: 2 / 5,
    createdRate: 3 / 5,
    sharedRate: 2 / 3,
    shareClicksTrend: [0, 1, 0, 1, 1, 0, 1, 2, 2],
    createTapsTrend: [0, 0, 0, 0, 0, 0, 0, 2, 3],
    installGateShownTrend: [0, 0, 0, 0, 0, 0, 0, 1, 1],
    createdTrend: [0, 0, 0, 0, 0, 0, 0, 1, 2],
    sharedTrend: [0, 0, 0, 0, 0, 0, 0, 1, 1],
    linkOpensTrend: [0, 0, 0, 0, 0, 0, 0, 1, 3],
    perSet: [
      {
        setId: "set-003-unreal",
        setTitle: "Form:at 003",
        setArtist: "Unreal",
        created: 2,
        shared: 1,
        linkOpens: 3,
      },
      {
        setId: "set-002-til",
        setTitle: "Form:at 002",
        setArtist: "t.i.l.",
        created: 1,
        shared: 1,
        linkOpens: 1,
      },
    ],
  },
  listening: {
    // totalMinutes over plays matches plays.total (41) above. One set's average
    // runs past a typical 90-minute set: cumulative time, replays included.
    totalMinutes: 1968,
    plays: 41,
    avgMinutesPerPlay: 48,
    weeklyMinutes: [80, 120, 95, 210, 160, 240, 300, 410, 352],
    perSet: [
      {
        setId: "set-002-til",
        setTitle: "Form:at 002",
        setArtist: "t.i.l.",
        minutes: 760,
        plays: 8,
        avgMinutesPerPlay: 95,
      },
      {
        setId: "set-003-unreal",
        setTitle: "Form:at 003",
        setArtist: "Unreal",
        minutes: 640,
        plays: 14,
        avgMinutesPerPlay: 45.7,
      },
      {
        setId: "set-002-hubey",
        setTitle: "Form:at 002",
        setArtist: "hubey",
        minutes: 568,
        plays: 19,
        avgMinutesPerPlay: 29.9,
      },
    ],
  },
  // One of each kind. The dates are fixed, so which of them fall inside a
  // chart depends on the day the page is opened.
  milestones: [
    { date: "2026-09-12", kind: "upload", label: "set added: Unreal @ Form:at 003" },
    { date: "2026-09-19", kind: "push", label: "push: Form:at 003 sets are up" },
    { date: "2026-10-02", kind: "launch", label: "instagram story launched on android" },
    { date: "2026-11-10", kind: "sale", label: "tickets on sale: form:at 004" },
    { date: "2026-12-05", kind: "event", label: "form:at 004" },
  ],
  calendarAdds: {
    // Deliberately 0: this is the fixture's one demonstration of the "nothing
    // recorded yet" empty state, which every other metric here skips past.
    // Says nothing about production's current count.
    total: 0,
  },
  installToPushConversion: {
    installAccepted: 9,
    pushSubscribers: 17,
    ratio: 17 / 9,
  },
  eventsTrackingStartDay: "2026-07-20",
  pushTrackingStartDay: "2026-07-22",
  isSampleData: true,
};

// SetsTab's picker buttons in sample-data mode (no D1 — local `pnpm dev`,
// Playwright e2e). people.tsx reads live sets from D1
// (~/data/sets-admin's fetchSetsPageData) everywhere else — this is
// deliberately NOT the build-time snapshot (@form-at/data/sets), which
// admin never has a reason to read: it's Access-gated and never runs
// offline, so a stale committed copy has no upside here, only the downside
// this fixture replaces (see TECH_DEBT/PWA_PROGRESS on the snapshot's own
// staleness history). Real ids/artists, not invented ones, and every id here
// must have a matching SAMPLE_SET_STATS entry below — sample-stats.test.ts
// asserts the two stay in sync.
export const SAMPLE_SETS: Array<{ id: string; artist: string }> = [
  { id: "set-002-til", artist: "t.i.l." },
  { id: "set-002-hubey", artist: "hubey" },
  { id: "set-002-brandon-lee-vear", artist: "Brandon Lee Vear" },
  { id: "set-002-julz-lever", artist: "Julz Lever" },
  { id: "set-003-unreal", artist: "Unreal" },
  { id: "set-003-iona-violet", artist: "Iona Violet" },
  { id: "set-003-julz-lever", artist: "Julz Lever" },
  { id: "set-seafield-sound-2026-hubey", artist: "hubey" },
  { id: "set-seafield-sound-2026-julz-lever", artist: "Julz Lever" },
  { id: "set-seafield-sound-2026-til", artist: "t.i.l." },
  { id: "set-004-hubey", artist: "hubey" },
  { id: "set-004-dzeko", artist: "Dzeko" },
  { id: "set-004-julz-lever", artist: "Julz Lever" },
];

// Substitutes for @form-at/data/set-stats's fetchSetStats (a shared,
// apps/web-consumed function this fixture must not touch) when the
// dashboard's per-set picker is in sample-data mode. Keyed by the real set
// IDs above so every picker button has fixture data.
export const SAMPLE_SET_STATS: Record<string, SetStats> = {
  "set-002-til": {
    playCount: 12,
    totalSeconds: 38400,
    // Deliberately exceeds t.i.l.'s own 45:18 (2718s) track length —
    // avgSeconds is cumulative playback, not furthest position reached
    // (see the avg_engaged_listening honesty caption), so a listener who
    // scrubs back and replays sections can push this past the track's own
    // duration. The fixture demonstrates the exact case that caption
    // exists for.
    avgSeconds: 3200,
    countryCount: 4,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb", "de", "us"],
    weeklyPlays: [1, 1, 2, 1, 2, 2, 1, 1, 1],
  },
  "set-002-hubey": {
    playCount: 18,
    totalSeconds: 11016,
    avgSeconds: 612,
    countryCount: 6,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb", "nl", "ie"],
    weeklyPlays: [2, 2, 3, 1, 3, 2, 2, 2, 1],
  },
  "set-002-brandon-lee-vear": {
    playCount: 7,
    totalSeconds: 6230,
    avgSeconds: 890,
    countryCount: 2,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb"],
    // Empty trend — a set with real lifetime plays but none in the visible
    // 60-day window (an old set, or one whose plays predate the window).
    weeklyPlays: [],
  },
  "set-002-julz-lever": {
    playCount: 4,
    totalSeconds: 624,
    avgSeconds: 156,
    countryCount: 1,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb"],
    weeklyPlays: [0, 0, 0, 0, 0, 1, 0, 2, 1],
  },
  "set-003-unreal": {
    playCount: 13,
    totalSeconds: 41600,
    avgSeconds: 3200,
    countryCount: 5,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb", "es", "de"],
    weeklyPlays: [1, 2, 1, 3, 2, 2, 1, 1, 0],
  },
  "set-003-iona-violet": {
    playCount: 8,
    totalSeconds: 9840,
    avgSeconds: 1230,
    countryCount: 3,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb", "ie"],
    weeklyPlays: [0, 1, 1, 2, 1, 1, 1, 1, 0],
  },
  "set-003-julz-lever": {
    playCount: 19,
    totalSeconds: 15960,
    avgSeconds: 840,
    countryCount: 4,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb", "nl"],
    weeklyPlays: [2, 3, 2, 3, 3, 2, 2, 1, 1],
  },
  "set-seafield-sound-2026-hubey": {
    playCount: 6,
    totalSeconds: 4980,
    avgSeconds: 830,
    countryCount: 2,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb"],
    weeklyPlays: [0, 0, 1, 1, 2, 1, 1, 0, 0],
  },
  "set-seafield-sound-2026-julz-lever": {
    playCount: 9,
    totalSeconds: 10530,
    avgSeconds: 1170,
    countryCount: 3,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb", "us"],
    // Empty trend — same "real lifetime plays, none in the visible 60-day
    // window" case set-002-brandon-lee-vear demonstrates above.
    weeklyPlays: [],
  },
  "set-seafield-sound-2026-til": {
    playCount: 5,
    totalSeconds: 3550,
    avgSeconds: 710,
    countryCount: 2,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb"],
    weeklyPlays: [0, 0, 0, 1, 1, 1, 1, 1, 0],
  },
  "set-004-hubey": {
    playCount: 8,
    totalSeconds: 7440,
    avgSeconds: 930,
    countryCount: 2,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb"],
    weeklyPlays: [0, 0, 0, 0, 0, 0, 0, 3, 5],
  },
  "set-004-dzeko": {
    playCount: 14,
    totalSeconds: 16380,
    avgSeconds: 1170,
    countryCount: 4,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb", "es"],
    weeklyPlays: [0, 0, 0, 0, 0, 0, 0, 6, 8],
  },
  "set-004-julz-lever": {
    playCount: 7,
    totalSeconds: 5880,
    avgSeconds: 840,
    countryCount: 2,
    firstPlay: null,
    lastPlay: null,
    topCountries: ["gb", "nl"],
    weeklyPlays: [0, 0, 0, 0, 0, 0, 0, 3, 4],
  },
};
