import { describe, expect, it } from "vitest";
import {
  countriesSentence,
  howMuchSentence,
  setsSentence,
  tapPlacesSentence,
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

describe("tapPlacesSentence", () => {
  const counts = (card: number, page: number, player: number) => ({
    card,
    "set-page": page,
    player,
  });
  const none = counts(0, 0, 0);

  it("names the place most shares and most saves come from, with the count of the total", () => {
    const parts = tapPlacesSentence({ shares: counts(14, 5, 3), saves: counts(2, 7, 1) });
    expect(text(parts)).toBe(
      "Most shares come from the set card in a list: 14 of 22. Most saves come from the set page: 7 of 10.",
    );
    expect(strongs(parts)).toEqual([
      "the set card in a list",
      "14 of 22",
      "the set page",
      "7 of 10",
    ]);
  });

  it("names no place for a kind with fewer than ten taps, and gives its count", () => {
    const parts = tapPlacesSentence({ shares: counts(14, 5, 3), saves: counts(2, 6, 1) });
    expect(text(parts)).toBe(
      "Most shares come from the set card in a list: 14 of 22. Too few saves to say from where: 9 so far.",
    );
    expect(strongs(parts)).toEqual(["the set card in a list", "14 of 22"]);
  });

  it("names no place for either kind while both have fewer than ten taps", () => {
    expect(text(tapPlacesSentence({ shares: counts(1, 0, 0), saves: counts(0, 9, 0) }))).toBe(
      "Too few shares to say from where: 1 so far. Too few saves to say from where: 9 so far.",
    );
  });

  it("says there is no save yet when only shares have a place", () => {
    expect(text(tapPlacesSentence({ shares: counts(0, 0, 10), saves: none }))).toBe(
      "Most shares come from the full player: 10 of 10. No save has been counted with its place yet.",
    );
  });

  it("says there is no share yet when only saves have a place", () => {
    expect(text(tapPlacesSentence({ shares: none, saves: counts(1, 0, 0) }))).toBe(
      "No share has been counted with its place yet. Too few saves to say from where: 1 so far.",
    );
  });

  it("names both places of a tie", () => {
    expect(text(tapPlacesSentence({ shares: counts(5, 5, 2), saves: counts(6, 3, 1) }))).toBe(
      "Shares come as often from the set card in a list and the set page: 5 each of 12. Most saves come from the set card in a list: 6 of 10.",
    );
  });

  it("names no place when the three tie", () => {
    expect(text(tapPlacesSentence({ shares: counts(4, 4, 4), saves: counts(2, 2, 2) }))).toBe(
      "Shares come evenly from the three places: 4 each of 12. Too few saves to say from where: 6 so far.",
    );
  });

  it("says so when no tap has a place yet", () => {
    expect(text(tapPlacesSentence({ shares: none, saves: none }))).toBe(
      "No share or save has been counted with its place yet.",
    );
  });

  it("gives no figure when the places couldn't be read", () => {
    const sentence = text(tapPlacesSentence(null));
    expect(sentence).toBe("The places of shares and saves couldn't be read just now.");
    expect(sentence).not.toMatch(/\d/);
  });
});
