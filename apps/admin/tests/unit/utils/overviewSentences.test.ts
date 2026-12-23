import { describe, expect, it } from "vitest";
import {
  type Part,
  busiestWeek,
  countChange,
  fmtHours,
  likesSentence,
  musicSentence,
  nightSentence,
  percentChange,
  visitsSentence,
} from "~/utils/overviewSentences";
import { overviewPeriod } from "~/utils/period";

const text = (parts: Part[]) => parts.map((part) => part.text).join("");
const strong = (parts: Part[]) => parts.filter((part) => part.strong).map((part) => part.text);

describe("percentChange", () => {
  it("gives the rounded change against the earlier value", () => {
    expect(percentChange(31, 18.6)).toEqual({ kind: "percent", percent: 67 });
    expect(percentChange(50, 100)).toEqual({ kind: "percent", percent: -50 });
    expect(percentChange(10, 10)).toEqual({ kind: "percent", percent: 0 });
  });

  it("gives no percentage when the earlier value is 0", () => {
    expect(percentChange(12, 0)).toEqual({ kind: "none" });
  });

  it("gives no percentage when either value could not be read", () => {
    expect(percentChange(null, 10)).toEqual({ kind: "none" });
    expect(percentChange(10, null)).toEqual({ kind: "none" });
  });
});

describe("countChange", () => {
  it("gives the signed difference", () => {
    expect(countChange(17, 12)).toEqual({ kind: "count", count: 5 });
    expect(countChange(9, 12)).toEqual({ kind: "count", count: -3 });
  });

  it("gives none when either value could not be read", () => {
    expect(countChange(null, 12)).toEqual({ kind: "none" });
  });
});

describe("fmtHours", () => {
  it("keeps one decimal under ten hours and none from ten up", () => {
    expect(fmtHours(7.8 * 3600)).toBe("7.8 hours");
    expect(fmtHours(31.2 * 3600)).toBe("31 hours");
    expect(fmtHours(3600)).toBe("1 hour");
    expect(fmtHours(0)).toBe("0 hours");
  });
});

describe("musicSentence", () => {
  it("says the hours, the change, and the average of the listens that count", () => {
    const parts = musicSentence({
      secondsLast: 31 * 3600,
      secondsBefore: 18.6 * 3600,
      countedSecondsLast: 26 * 3600,
      listensLast: 52,
    });
    expect(text(parts)).toBe(
      "31 hours listened in the last 4 weeks, 67% more than the 4 before. A listen lasts 30 minutes on average.",
    );
    expect(strong(parts)).toEqual(["31 hours", "67% more", "30 minutes"]);
  });

  it("says less when it went down, and the same when it did not move", () => {
    expect(
      text(
        musicSentence({
          secondsLast: 3600,
          secondsBefore: 7200,
          countedSecondsLast: 3600,
          listensLast: 2,
        }),
      ),
    ).toContain("50% less than the 4 before");
    expect(
      text(
        musicSentence({
          secondsLast: 3600,
          secondsBefore: 3600,
          countedSecondsLast: 3600,
          listensLast: 2,
        }),
      ),
    ).toContain("the same as the 4 before");
  });

  it("makes no comparison when nothing was listened to in the four weeks before", () => {
    expect(
      text(
        musicSentence({
          secondsLast: 7200,
          secondsBefore: 0,
          countedSecondsLast: 7200,
          listensLast: 4,
        }),
      ),
    ).toBe(
      "2 hours listened in the last 4 weeks. Nothing was listened to in the 4 before. A listen lasts 30 minutes on average.",
    );
  });

  it("says so when nothing was listened to", () => {
    expect(
      text(
        musicSentence({ secondsLast: 0, secondsBefore: 0, countedSecondsLast: 0, listensLast: 0 }),
      ),
    ).toBe("Nothing was listened to in the last 4 weeks.");
  });

  it("says the numbers couldn't be read, with no figure, when they are unavailable", () => {
    const sentence = text(musicSentence(null));
    expect(sentence).toBe("The listening numbers couldn't be read just now.");
    expect(sentence).not.toMatch(/\d/);
  });
});

describe("visitsSentence", () => {
  it("says the visits, the change and the busiest week", () => {
    const parts = visitsSentence({
      last: 350,
      before: 199,
      missingDays: 0,
      busiest: "Form:at 004",
    });
    expect(text(parts)).toBe(
      "350 visits in the last 4 weeks, 76% more than the 4 before. The busiest week was the week of Form:at 004.",
    );
    expect(strong(parts)).toEqual(["350 visits", "76% more"]);
  });

  it("gives what was counted and no comparison when part of the period was not covered", () => {
    const parts = visitsSentence({ last: 343, before: null, missingDays: 2, busiest: null });
    expect(text(parts)).toBe(
      "343 visits counted in the last 4 weeks. 2 days of the period could not be read, so there is no comparison with the 4 before.",
    );
  });

  it("says one day in the singular", () => {
    expect(
      text(visitsSentence({ last: 10, before: null, missingDays: 1, busiest: null })),
    ).toContain("1 day of the period");
  });

  it("says so when nobody came", () => {
    expect(text(visitsSentence({ last: 0, before: 0, missingDays: 0, busiest: null }))).toBe(
      "No visits in the last 4 weeks.",
    );
  });

  it("says the numbers couldn't be read when they are unavailable", () => {
    expect(text(visitsSentence(null))).toBe("The visits couldn't be read just now.");
    expect(text(visitsSentence({ last: null, before: null, missingDays: 56, busiest: null }))).toBe(
      "The visits couldn't be read just now.",
    );
  });
});

describe("likesSentence", () => {
  const taps = [
    { label: "Tickets", count: 64 },
    { label: "Listen", count: 51 },
  ];

  it("names the most tapped button and the most saved set", () => {
    const parts = likesSentence({ homeTaps: taps, mostSavedSet: "hubey · Form:at 002" });
    expect(text(parts)).toBe(
      "On the home page, people tap Tickets most. The set saved most is hubey · Form:at 002.",
    );
    expect(strong(parts)).toEqual(["Tickets", "hubey · Form:at 002"]);
  });

  it("says so when nothing was tapped or saved", () => {
    expect(
      text(likesSentence({ homeTaps: [{ label: "Tickets", count: 0 }], mostSavedSet: null })),
    ).toBe("Nobody tapped a button on the home page in the last 4 weeks. No set was saved.");
  });

  it("says the taps couldn't be read when they are unavailable", () => {
    expect(text(likesSentence({ homeTaps: null, mostSavedSet: null }))).toBe(
      "The taps couldn't be read just now.",
    );
  });
});

describe("nightSentence", () => {
  const night = { title: "Form:at 004", paid: 131, checkedIn: 123, door: { cash: 30, card: 11 } };

  it("adds scanned tickets and door sales, and counts the tickets never scanned", () => {
    const parts = nightSentence(night);
    expect(text(parts)).toBe(
      "164 people came in at Form:at 004: 123 with a ticket bought online and 41 who paid at the door. 8 tickets were never scanned.",
    );
    expect(strong(parts)).toEqual(["164 people", "123", "41", "8"]);
  });

  it("gives the online numbers and says the door's are unavailable when there are none", () => {
    expect(text(nightSentence({ ...night, door: null }))).toBe(
      "123 people came in at Form:at 004 with a ticket bought online. 8 tickets were never scanned. The door numbers are unavailable.",
    );
  });

  it("says one ticket in the singular, and nothing about unscanned tickets when all came", () => {
    expect(text(nightSentence({ ...night, paid: 124 }))).toContain("1 ticket was never scanned.");
    expect(text(nightSentence({ ...night, paid: 123 }))).not.toContain("never scanned");
  });

  it("says so when the night has nothing recorded", () => {
    expect(
      text(
        nightSentence({ title: "Form:at 004", paid: 0, checkedIn: 0, door: { cash: 0, card: 0 } }),
      ),
    ).toBe("No tickets or door sales are recorded for Form:at 004.");
  });

  it("says the night couldn't be read when it is unavailable", () => {
    expect(text(nightSentence(null))).toBe("The last night's numbers couldn't be read just now.");
  });
});

describe("busiestWeek", () => {
  const period = overviewPeriod(new Date("2026-12-16T12:00:00Z"));
  const week = (value: number | null, daysRead = 7) => ({ value, daysRead });
  const quiet = [week(1), week(1), week(1), week(1), week(1), week(1)];

  it("names the week by the night that falls in it", () => {
    const name = busiestWeek([...quiet, week(140), week(52)], period, [
      { date: "2026-12-05", title: "Form:at 004" },
    ]);
    expect(name).toBe("Form:at 004");
  });

  it("names the week by its Monday when no night falls in it", () => {
    expect(busiestWeek([...quiet, week(40), week(52)], period, [])).toBe("7 Dec");
  });

  it("looks only at the last four weeks, and only at complete ones", () => {
    expect(busiestWeek([week(999), ...quiet.slice(1), week(40), week(52)], period, [])).toBe(
      "7 Dec",
    );
    expect(busiestWeek([...quiet, week(40), week(900, 6)], period, [])).toBe("30 Nov");
  });

  it("names none when no complete week has a visit", () => {
    const empty = [week(0), week(0), week(0), week(null, 0)];
    expect(busiestWeek([...quiet.slice(0, 4), ...empty], period, [])).toBeNull();
  });
});
