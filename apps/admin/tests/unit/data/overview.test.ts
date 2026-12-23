import { type Event, getEvent } from "@form-at/data/events";
import { describe, expect, it } from "vitest";
import {
  readDailyAppOpens,
  readDailyListening,
  readHomeTaps,
  readLastNight,
  readOverview,
  readPushDevices,
  readSetActions,
  readTopSets,
  visitsForPeriod,
} from "~/data/overview";
import type { RumHistory } from "~/data/rum-history";
import { overviewPeriod } from "~/utils/period";

const NOW = new Date("2026-12-16T12:00:00Z");
const period = overviewPeriod(NOW);

type Call = { sql: string; params: unknown[] };

// A fake D1 that answers each statement by the first matching piece of its
// SQL and records what was bound, so a test can assert both the mapping of
// the rows and the window the query asked for. `fail` makes a statement throw.
function fakeD1(answers: [match: string, rows: Record<string, unknown>[]][], fail?: string) {
  const calls: Call[] = [];
  const db = {
    prepare: (sql: string) => {
      const call: Call = { sql, params: [] };
      calls.push(call);
      const rows = () => {
        if (fail && sql.includes(fail)) throw new Error("D1 down");
        return answers.find(([match]) => sql.includes(match))?.[1] ?? [];
      };
      const statement = {
        bind: (...params: unknown[]) => {
          call.params = params;
          return statement;
        },
        all: async () => ({ results: rows() }),
        first: async () => rows()[0] ?? null,
      };
      return statement;
    },
  };
  return { db: db as unknown as D1Database, calls };
}

const whole = [period.startMs, period.endMs];
const lastFour = [period.midMs, period.endMs];

describe("readDailyAppOpens", () => {
  it("gives one count per day of the period, and asks for the period only", async () => {
    const { db, calls } = fakeD1([["app_launch", [{ day: "2026-10-20", count: 4 }]]]);
    const daily = await readDailyAppOpens(db, period);
    expect(daily).toHaveLength(56);
    expect(daily[1]).toBe(4);
    expect(daily[0]).toBe(0);
    expect(calls[0]?.params).toEqual(whole);
  });
});

describe("readDailyListening", () => {
  it("gives seconds per day and the listens of each half", async () => {
    const { db, calls } = fakeD1([
      ["GROUP BY day", [{ day: "2026-12-13", count: 3600 }]],
      [
        "GROUP BY half",
        [
          { half: 0, listens: 20, seconds: 9000 },
          { half: 1, listens: 52, seconds: 40_000 },
        ],
      ],
    ]);
    const listening = await readDailyListening(db, period);
    expect(listening.dailySeconds[55]).toBe(3600);
    expect(listening.listensBefore).toBe(20);
    expect(listening.listensLast).toBe(52);
    expect(listening.countedSecondsLast).toBe(40_000);
    expect(calls[0]?.params).toEqual(whole);
    expect(calls[1]?.params).toEqual([period.midMs, period.startMs, period.endMs]);
  });

  it("counts no listens in a half with no row", async () => {
    const { db } = fakeD1([["GROUP BY half", [{ half: 1, listens: 3, seconds: 90 }]]]);
    const listening = await readDailyListening(db, period);
    expect(listening.listensBefore).toBe(0);
    expect(listening.listensLast).toBe(3);
  });
});

describe("readTopSets", () => {
  it("lists sets by seconds over the last four weeks only", async () => {
    const { db, calls } = fakeD1([
      [
        "GROUP BY set_id",
        [
          { set_id: "no-such-set", set_title: "002", set_artist: "hubey", seconds: 7200 },
          { set_id: "other", set_title: "003", set_artist: "Unreal", seconds: 3600 },
        ],
      ],
    ]);
    const sets = await readTopSets(db, period);
    expect(sets).toEqual([
      { setId: "no-such-set", title: "002", artist: "hubey", seconds: 7200 },
      { setId: "other", title: "003", artist: "Unreal", seconds: 3600 },
    ]);
    expect(calls[0]?.params).toEqual(lastFour);
    expect(calls[0]?.sql).toContain("LIMIT 5");
  });
});

describe("readHomeTaps", () => {
  it("counts each home button over the last four weeks, most tapped first, 0 for none", async () => {
    const { db, calls } = fakeD1([
      [
        "home_tickets_click",
        [
          { event_type: "home_play_click", n: 51 },
          { event_type: "home_tickets_click", n: 64 },
        ],
      ],
    ]);
    const taps = await readHomeTaps(db, period);
    expect(taps.map((tap) => [tap.label, tap.count])).toEqual([
      ["Tickets", 64],
      ["Listen", 51],
      ["Instagram", 0],
      ["Community", 0],
      ["Your tickets", 0],
    ]);
    expect(calls[0]?.params).toEqual(lastFour);
  });
});

describe("readSetActions", () => {
  it("counts what people do with sets and names the most saved one", async () => {
    const { db, calls } = fakeD1([
      [
        "GROUP BY event_type",
        [
          { event_type: "save_click", n: 22 },
          { event_type: "share_click", n: 8 },
          { event_type: "story_video_created", n: 5 },
          { event_type: "dj_story_downloaded", n: 3 },
          { event_type: "dj_story_shared", n: 1 },
        ],
      ],
      ["GROUP BY set_id", [{ set_id: "no-such-set", n: 9 }]],
    ]);
    const actions = await readSetActions(db, period);
    expect(actions.counts.map((action) => [action.label, action.count])).toEqual([
      ["Save a set", 22],
      ["Share a set", 8],
      ["Make a Story", 5],
      ["Download or share a DJ Story", 4],
    ]);
    expect(actions.mostSavedSetId).toBe("no-such-set");
    expect(calls[0]?.params).toEqual(lastFour);
    expect(calls[1]?.params).toEqual(lastFour);
  });

  it("names no set when none was saved", async () => {
    const { db } = fakeD1([]);
    expect((await readSetActions(db, period)).mostSavedSetId).toBeNull();
  });
});

describe("readPushDevices", () => {
  it("counts devices today and those already there 28 days ago", async () => {
    const { db, calls } = fakeD1([["push_subscriptions", [{ today: 17, earlier: 12 }]]]);
    expect(await readPushDevices(db, NOW)).toEqual({ today: 17, earlier: 12 });
    expect(calls[0]?.params).toEqual([NOW.getTime() - 28 * 86_400_000]);
  });
});

describe("readLastNight", () => {
  it("counts tickets and door sales for the night, and selects no buyer data", async () => {
    const { db, calls } = fakeD1([
      ["FROM tickets", [{ paid: 131, checked_in: 123 }]],
      ["door_settings", [{ price_pence: 1200, cash: 30, card: 11, expected_cash: 36000 }]],
    ]);
    const night = await readLastNight(db, "format-004");
    expect(night).toEqual({
      eventId: "format-004",
      paid: 131,
      checkedIn: 123,
      door: { cash: 30, card: 11 },
    });
    expect(calls[0]?.params).toEqual(["format-004"]);
    expect(calls[0]?.sql).not.toMatch(/email|name/i);
  });

  it("keeps the door numbers null when the night has no door row", async () => {
    const { db } = fakeD1([["FROM tickets", [{ paid: 5, checked_in: 0 }]]]);
    expect((await readLastNight(db, "format-004")).door).toBeNull();
  });
});

describe("visitsForPeriod", () => {
  const history = (days: RumHistory["days"]) => ({ days }) as RumHistory;

  it("takes each day's visits, keeping an uncovered day null", () => {
    const visits = visitsForPeriod(
      history([
        { day: "2026-10-19", visits: 7, pageLoads: 9, botPageLoads: 1 },
        { day: "2026-10-20", visits: null, pageLoads: null, botPageLoads: null },
        { day: "2026-10-21", visits: 0, pageLoads: 0, botPageLoads: 0 },
      ]),
      period,
    );
    expect(visits.slice(0, 3)).toEqual([7, null, 0]);
  });

  it("makes a day the archive never reached null, never 0", () => {
    const visits = visitsForPeriod(
      history([{ day: "2026-12-01", visits: 3, pageLoads: 3, botPageLoads: 0 }]),
      period,
    );
    expect(visits).toHaveLength(56);
    expect(visits[0]).toBeNull();
    expect(visits[55]).toBeNull();
    expect(visits[period.days.indexOf("2026-12-01")]).toBe(3);
  });
});

describe("readOverview", () => {
  it("keeps every other block when one read fails, and that block is null", async () => {
    const { db } = fakeD1([["push_subscriptions", [{ today: 17, earlier: 12 }]]], "app_launch");
    const overview = await readOverview(db, NOW);
    expect(overview.appOpens).toBeNull();
    expect(overview.push).toEqual({ today: 17, earlier: 12 });
    expect(overview.listening?.dailySeconds).toHaveLength(56);
    expect(overview.isSampleData).toBe(false);
  });

  it("names the most saved set by its id when the catalogue doesn't hold it", async () => {
    const { db } = fakeD1([["event_type = 'save_click'", [{ set_id: "set-new", n: 4 }]]]);
    expect((await readOverview(db, NOW)).mostSavedSet).toBe("set-new");
  });

  it("leaves the visit sources null when their read throws, and keeps the rest", async () => {
    const { db } = fakeD1(
      [["push_subscriptions", [{ today: 17, earlier: 12 }]]],
      "FROM visit_sources",
    );
    const overview = await readOverview(db, NOW);
    expect(overview.visitSources).toBeNull();
    expect(overview.push).toEqual({ today: 17, earlier: 12 });
  });

  it("leaves the visit sources null when the first-arrival read answers no row", async () => {
    const { db } = fakeD1([]);
    expect((await readOverview(db, NOW)).visitSources).toBeNull();
  });

  it("gives an empty so-far list for an empty table, which is not a failed read", async () => {
    const { db } = fakeD1([["MIN(created_at)", [{ first: null }]]]);
    expect((await readOverview(db, NOW)).visitSources).toEqual({
      sources: [],
      kind: "soFar",
      sinceDay: null,
    });
  });

  const night004 = getEvent("format-004") as Event;
  const toCome: Event = { ...night004, id: "format-next", date: "2027-03-01" };

  it("reports the latest ended night while a later one is coming", async () => {
    const { db, calls } = fakeD1([["checked_in", [{ paid: 5, checked_in: 3 }]]]);
    const overview = await readOverview(db, NOW, [toCome, night004]);
    expect(overview.lastNight).toMatchObject({ eventId: "format-004", paid: 5, checkedIn: 3 });
    expect(calls.find((call) => call.sql.includes("checked_in"))?.params).toEqual(["format-004"]);
  });

  it("leaves the last night out while no night has ended, which is not a failed read", async () => {
    const { db } = fakeD1([["checked_in", [{ paid: 5, checked_in: 3 }]]]);
    expect((await readOverview(db, NOW, [toCome])).lastNight).toBeUndefined();
  });

  it("gives the period it read", async () => {
    const { db } = fakeD1([]);
    const overview = await readOverview(db, NOW);
    expect(overview.period.startDay).toBe("2026-10-19");
    expect(overview.period.endDay).toBe("2026-12-13");
  });
});
