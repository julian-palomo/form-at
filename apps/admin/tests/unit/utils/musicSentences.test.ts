import { describe, expect, it } from "vitest";
import {
  countriesSentence,
  howMuchSentence,
  setsSentence,
  whenSentence,
} from "~/utils/musicSentences";
import type { Part } from "~/utils/overviewSentences";

const text = (parts: Part[]) => parts.map((part) => part.text).join("");
const strongs = (parts: Part[]) => parts.filter((part) => part.strong).map((part) => part.text);

const row = (name: string, seconds: number, reach: number | null) => ({
  setId: name,
  name,
  seconds,
  listens: seconds > 0 ? 4 : 0,
  reach,
  saves: 0,
});

describe("howMuchSentence", () => {
  it("says the hours, the listens and the share played from a saved set", () => {
    const parts = howMuchSentence({
      seconds: 31 * 3600,
      listens: 52,
      savedShare: { fromSaved: 12, notFromSaved: 36, unknown: 4 },
    });
    expect(text(parts)).toBe(
      "31 hours in the last 4 weeks, over 52 listens. 25% of them played from a saved set, with no need for signal.",
    );
    expect(strongs(parts)).toEqual(["31 hours", "52 listens", "25%"]);
  });

  it("says one listen in the singular", () => {
    const parts = howMuchSentence({ seconds: 3600, listens: 1, savedShare: null });
    expect(text(parts)).toContain("1 hour in the last 4 weeks, over 1 listen.");
  });

  it("gives no share when no listen says whether it was from a saved set", () => {
    const parts = howMuchSentence({
      seconds: 3600,
      listens: 3,
      savedShare: { fromSaved: 0, notFromSaved: 0, unknown: 3 },
    });
    expect(text(parts)).toBe("1 hour in the last 4 weeks, over 3 listens.");
  });

  it("says so when the share couldn't be read, with no figure for it", () => {
    const parts = howMuchSentence({ seconds: 7200, listens: 3, savedShare: null });
    expect(text(parts)).toBe(
      "2 hours in the last 4 weeks, over 3 listens. How many played from a saved set couldn't be read.",
    );
  });

  it("says nothing was listened to", () => {
    expect(text(howMuchSentence({ seconds: 0, listens: 0, savedShare: null }))).toBe(
      "Nothing was listened to in the last 4 weeks.",
    );
  });

  it("has no figure when the listening couldn't be read", () => {
    expect(text(howMuchSentence(null))).toBe("The listening numbers couldn't be read just now.");
  });
});

describe("setsSentence", () => {
  it("names the set with the most hours and the one heard closest to the end", () => {
    const parts = setsSentence([row("hubey · 002", 9000, 0.4), row("t.i.l. · 002", 8000, 0.8)]);
    expect(text(parts)).toBe(
      "hubey · 002 has the most hours. t.i.l. · 002 is the one heard closest to the end.",
    );
    expect(strongs(parts)).toEqual(["hubey · 002", "t.i.l. · 002"]);
  });

  it("says it once when it is the same set", () => {
    const parts = setsSentence([row("hubey · 002", 9000, 0.9), row("t.i.l. · 002", 8000, 0.8)]);
    expect(text(parts)).toBe(
      "hubey · 002 has the most hours, and is also the one heard closest to the end.",
    );
  });

  it("names only the most listened when no set has a known length", () => {
    expect(text(setsSentence([row("hubey · 002", 9000, null)]))).toBe(
      "hubey · 002 has the most hours.",
    );
  });

  it("says no set was listened to", () => {
    expect(text(setsSentence([row("hubey · 002", 0, null)]))).toBe(
      "No set was listened to in the last 4 weeks.",
    );
    expect(text(setsSentence([]))).toBe("No set was listened to in the last 4 weeks.");
  });

  it("has no figure when the sets couldn't be read", () => {
    expect(text(setsSentence(null))).toBe("The sets couldn't be read just now.");
  });
});

describe("countriesSentence", () => {
  it("names the first two countries", () => {
    const parts = countriesSentence([
      { label: "United Kingdom", seconds: 700 },
      { label: "Spain", seconds: 180 },
      { label: "Elsewhere", seconds: 60 },
      { label: "Unknown", seconds: 900 },
    ]);
    expect(text(parts)).toBe("Most listening is from United Kingdom, then Spain.");
    expect(strongs(parts)).toEqual(["United Kingdom", "Spain"]);
  });

  it("names one country when there is only one", () => {
    expect(text(countriesSentence([{ label: "United Kingdom", seconds: 700 }]))).toBe(
      "All the listening is from United Kingdom.",
    );
  });

  it("says the country isn't known when no listen has one", () => {
    expect(text(countriesSentence([{ label: "Unknown", seconds: 700 }]))).toBe(
      "Where the listening comes from isn't known.",
    );
  });

  it("never names the Tor network as a country", () => {
    expect(
      text(
        countriesSentence([
          { label: "Tor network", seconds: 900 },
          { label: "Spain", seconds: 100 },
        ]),
      ),
    ).toBe("The listening we can place is from Spain.");
  });

  it("says nothing was listened to", () => {
    expect(text(countriesSentence([]))).toBe("Nothing was listened to in the last 4 weeks.");
  });

  it("has no figure when the countries couldn't be read", () => {
    expect(text(countriesSentence(null))).toBe("The countries couldn't be read just now.");
  });
});

describe("whenSentence", () => {
  const MON = 0;
  const SAT = 5;
  const SUN = 6;
  // Listens placed on days and hours; the totals of both always agree.
  const times = (days: [number, number][], hours: [number, number][]) => {
    const byWeekday = Array<number>(7).fill(0);
    const byHour = Array<number>(24).fill(0);
    for (const [day, n] of days) byWeekday[day] = n;
    for (const [hour, n] of hours) byHour[hour] = n;
    return { byWeekday, byHour, listens: byWeekday.reduce((a, b) => a + b, 0) };
  };

  it("names the day and the hour with most listens", () => {
    const parts = whenSentence(
      times(
        [
          [SUN, 14],
          [SAT, 10],
        ],
        [
          [21, 15],
          [9, 9],
        ],
      ),
    );
    expect(text(parts)).toBe("Listens start most often on Sunday, and around 9pm.");
    expect(strongs(parts)).toEqual(["Sunday", "9pm"]);
  });

  it("names both of two tied days and of two tied hours", () => {
    const parts = whenSentence(
      times(
        [
          [SAT, 12],
          [SUN, 12],
        ],
        [
          [21, 12],
          [22, 12],
        ],
      ),
    );
    expect(text(parts)).toBe(
      "Listens start most often on Saturday and Sunday, and around 9pm and 10pm.",
    );
  });

  it("names no day or hour when more than two tie", () => {
    const parts = whenSentence(
      times(
        [
          [MON, 8],
          [SAT, 8],
          [SUN, 8],
        ],
        [
          [1, 8],
          [2, 8],
          [3, 8],
        ],
      ),
    );
    expect(text(parts)).toBe(
      "Listens start on no day in particular, and at no hour in particular.",
    );
  });

  it("says midnight and noon in words", () => {
    expect(text(whenSentence(times([[SUN, 20]], [[0, 20]])))).toBe(
      "Listens start most often on Sunday, and around midnight.",
    );
    expect(text(whenSentence(times([[SUN, 20]], [[12, 20]])))).toBe(
      "Listens start most often on Sunday, and around noon.",
    );
    expect(text(whenSentence(times([[SUN, 20]], [[1, 20]])))).toContain("around 1am");
    expect(text(whenSentence(times([[SUN, 20]], [[23, 20]])))).toContain("around 11pm");
  });

  it("says there are too few listens under twenty", () => {
    expect(text(whenSentence(times([[SUN, 19]], [[21, 19]])))).toBe(
      "Too few listens in these eight weeks to say when people listen: 19 so far.",
    );
  });

  it("says no listens started", () => {
    expect(text(whenSentence(times([], [])))).toBe("No listens started in these eight weeks.");
  });

  it("gives no figure when it couldn't be read", () => {
    expect(text(whenSentence(null))).toBe("When people listen couldn't be read just now.");
  });
});
