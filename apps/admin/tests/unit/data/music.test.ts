import { describe, expect, it } from "vitest";
import {
  LEAVING_CURVE_MIN_LISTENS,
  leavingCurve,
  readCountries,
  readMusic,
  readSavedShare,
  readSetRows,
  toCountryShares,
} from "~/data/music";
import { overviewPeriod } from "~/utils/period";

const NOW = new Date("2026-12-16T12:00:00Z");
const period = overviewPeriod(NOW);
const lastFour = [period.midMs, period.endMs];

type Call = { sql: string; params: unknown[] };

// A fake D1 that answers each statement by the first matching piece of its
// SQL and records what was bound. `fail` makes a matching statement throw.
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

const setRow = (id: string, artist: string, duration: string | null) => ({
  id,
  title: "Form:at 002",
  artist,
  date: "2026-04-24",
  venue: null,
  description: null,
  duration,
  src: "https://cdn.example/x.mp3",
  artwork: null,
  artwork_original_url: null,
  peaks: null,
  peaks_status: "ready",
  size_bytes: null,
  created_at: 1,
});

describe("readSavedShare", () => {
  it("counts listens from a saved set, not from one, and unknown, over the last four weeks", async () => {
    const { db, calls } = fakeD1([
      [
        "MAX(is_offline)",
        [
          { saved: 1, listens: 6 },
          { saved: 0, listens: 18 },
          { saved: null, listens: 3 },
        ],
      ],
    ]);
    expect(await readSavedShare(db, period)).toEqual({
      fromSaved: 6,
      notFromSaved: 18,
      unknown: 3,
    });
    expect(calls[0]?.params).toEqual(lastFour);
  });

  it("is all zeros when nothing was listened", async () => {
    const { db } = fakeD1([]);
    expect(await readSavedShare(db, period)).toEqual({ fromSaved: 0, notFromSaved: 0, unknown: 0 });
  });
});

describe("readSetRows", () => {
  it("gives every set of the catalogue a row, with its listening and saves of the last four weeks", async () => {
    const { db, calls } = fakeD1([
      ["FROM sets", [setRow("a", "hubey", "1:00:00"), setRow("b", "t.i.l.", "45:00")]],
      ["FROM plays", [{ set_id: "a", seconds: 7200, listens: 4 }]],
      ["save_click", [{ set_id: "b", n: 3 }]],
    ]);
    const rows = await readSetRows(db, period);
    expect(rows).toEqual([
      { setId: "a", name: "hubey · Form:at 002", seconds: 7200, listens: 4, reach: 0.5, saves: 0 },
      { setId: "b", name: "t.i.l. · Form:at 002", seconds: 0, listens: 0, reach: null, saves: 3 },
    ]);
    const plays = calls.find((call) => call.sql.includes("FROM plays"));
    const saves = calls.find((call) => call.sql.includes("save_click"));
    expect(plays?.params).toEqual(lastFour);
    expect(saves?.params).toEqual(lastFour);
  });

  it("caps how far a listen gets at the whole set, and has none without a duration", async () => {
    const { db } = fakeD1([
      ["FROM sets", [setRow("a", "hubey", "10:00"), setRow("b", "t.i.l.", null)]],
      [
        "FROM plays",
        [
          { set_id: "a", seconds: 3000, listens: 2 },
          { set_id: "b", seconds: 600, listens: 1 },
        ],
      ],
    ]);
    const rows = await readSetRows(db, period);
    expect(rows.map((row) => row.reach)).toEqual([1, null]);
  });

  it("orders the sets by time listened", async () => {
    const { db } = fakeD1([
      ["FROM sets", [setRow("a", "hubey", "10:00"), setRow("b", "t.i.l.", "10:00")]],
      ["FROM plays", [{ set_id: "b", seconds: 900, listens: 2 }]],
    ]);
    expect((await readSetRows(db, period)).map((row) => row.setId)).toEqual(["b", "a"]);
  });
});

describe("toCountryShares", () => {
  it("keeps the top three countries, then Elsewhere, then Unknown", () => {
    const shares = toCountryShares([
      { country: "GB", seconds: 700 },
      { country: "unknown", seconds: 900 },
      { country: "ES", seconds: 180 },
      { country: "LT", seconds: 60 },
      { country: "DE", seconds: 40 },
      { country: "XX", seconds: 100 },
      { country: "FR", seconds: 20 },
    ]);
    expect(shares).toEqual([
      { label: "United Kingdom", seconds: 700 },
      { label: "Spain", seconds: 180 },
      { label: "Lithuania", seconds: 60 },
      { label: "Elsewhere", seconds: 60 },
      { label: "Unknown", seconds: 1000 },
    ]);
  });

  it("has no Elsewhere or Unknown row when there is nothing in them", () => {
    expect(toCountryShares([{ country: "GB", seconds: 10 }])).toEqual([
      { label: "United Kingdom", seconds: 10 },
    ]);
  });

  it("survives a code that can't be named", () => {
    expect(toCountryShares([{ country: "T1", seconds: 5 }])).toEqual([
      { label: "Tor network", seconds: 5 },
    ]);
  });
});

describe("readCountries", () => {
  it("asks for the last four weeks", async () => {
    const { db, calls } = fakeD1([["GROUP BY country", [{ country: "GB", seconds: 10 }]]]);
    expect(await readCountries(db, period)).toEqual([{ label: "United Kingdom", seconds: 10 }]);
    expect(calls[0]?.params).toEqual(lastFour);
  });
});

describe("leavingCurve", () => {
  it("has no curve under the least listens, only the count so far", () => {
    const ends = Array.from({ length: LEAVING_CURVE_MIN_LISTENS - 1 }, () => 100);
    expect(leavingCurve(ends, 600)).toEqual({
      listens: LEAVING_CURVE_MIN_LISTENS - 1,
      points: null,
    });
  });

  it("has no curve for a set with no duration", () => {
    const ends = Array.from({ length: 30 }, () => 100);
    expect(leavingCurve(ends, null)).toEqual({ listens: 30, points: null });
  });

  it("gives the share of listens still going at each tenth of the set", () => {
    // 20 listens of a 1000-second set: 10 end at 250s, 5 at 600s, 5 at 1000s.
    const ends = [...Array(10).fill(250), ...Array(5).fill(600), ...Array(5).fill(1000)];
    expect(leavingCurve(ends, 1000)).toEqual({
      listens: 20,
      points: [1, 1, 1, 0.5, 0.5, 0.5, 0.5, 0.25, 0.25, 0.25, 0.25],
    });
  });

  it("counts an end past the set's length as reaching the end", () => {
    const ends = Array(20).fill(1200);
    expect(leavingCurve(ends, 1000).points?.[10]).toBe(1);
  });
});

describe("readMusic", () => {
  it("keeps every other block when one read fails, and that block is null", async () => {
    const { db } = fakeD1(
      [["GROUP BY country", [{ country: "GB", seconds: 10 }]]],
      "MAX(is_offline)",
    );
    const music = await readMusic(db, NOW);
    expect(music.savedShare).toBeNull();
    expect(music.countries).toEqual([{ label: "United Kingdom", seconds: 10 }]);
    expect(music.listening?.dailySeconds).toHaveLength(56);
    expect(music.isSampleData).toBe(false);
  });

  it("reads the tap places from the last four weeks up to now, this week included", async () => {
    const { db, calls } = fakeD1([
      ["GROUP BY event_type, place", [{ event_type: "share_click", place: "card", n: 3 }]],
    ]);
    const music = await readMusic(db, NOW);
    expect(music.tapPlaces?.shares.card).toBe(3);
    const call = calls.find(({ sql }) => sql.includes("GROUP BY event_type, place"));
    expect(call?.params).toEqual([period.midMs, NOW.getTime()]);
  });

  it("has no tap places, and never zeros, when their read fails", async () => {
    const { db } = fakeD1([], "GROUP BY event_type, place");
    const music = await readMusic(db, NOW);
    expect(music.tapPlaces).toBeNull();
    expect(music.listening?.dailySeconds).toHaveLength(56);
  });

  it("gives the period it read", async () => {
    const { db } = fakeD1([]);
    const music = await readMusic(db, NOW);
    expect(music.period.startDay).toBe("2026-10-19");
    expect(music.period.endDay).toBe("2026-12-13");
  });
});
