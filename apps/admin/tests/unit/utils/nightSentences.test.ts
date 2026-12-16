import { describe, expect, it } from "vitest";
import type { NightMoney } from "~/data/nights";
import {
  NIGHT_HOW_TO_READ,
  cameInSentence,
  fmtMoney,
  moneySentence,
  repeatSentence,
  saleSentence,
  soldSentence,
  wentSentence,
} from "~/utils/nightSentences";
import type { Part } from "~/utils/overviewSentences";

const text = (parts: Part[]) => parts.map((part) => part.text).join("");
const TITLE = "Form:at 004";

const money = (onlinePence: number, door: NightMoney["door"]): NightMoney => ({
  tiers: [{ name: "early", pricePence: 800, tickets: onlinePence / 800, pence: onlinePence }],
  door,
  onlinePence,
});
const taking = (people: number, pence: number) => ({ people, pence });

describe("fmtMoney", () => {
  it("writes whole pounds without pence and groups thousands", () => {
    expect(fmtMoney(198_200)).toBe("£1,982");
    expect(fmtMoney(0)).toBe("£0");
    expect(fmtMoney(1_234_567_00)).toBe("£1,234,567");
  });

  it("keeps the pence when there are some", () => {
    expect(fmtMoney(125_050)).toBe("£1,250.50");
  });
});

describe("wentSentence", () => {
  it("says who came in, as the Overview does", () => {
    expect(
      text(wentSentence({ title: TITLE, paid: 131, checkedIn: 123, door: { cash: 26, card: 15 } })),
    ).toBe(
      "164 people came in at Form:at 004: 123 with a ticket bought online and 41 who paid at the door. 8 tickets were never scanned.",
    );
  });

  it("never calls a picked night the last night when it couldn't be read", () => {
    const sentence = text(wentSentence(null));
    expect(sentence).toBe("This night's numbers couldn't be read just now.");
    expect(sentence).not.toMatch(/\d|last night/);
  });
});

describe("saleSentence", () => {
  it("gives the tickets sold and left online", () => {
    expect(text(saleSentence({ title: TITLE, sold: 12, left: 138, held: 0 }))).toBe(
      "12 tickets sold for Form:at 004, 138 left online.",
    );
  });

  it("adds the tickets open checkouts hold", () => {
    expect(text(saleSentence({ title: TITLE, sold: 1, left: 10, held: 2 }))).toBe(
      "1 ticket sold for Form:at 004, 10 left online. 2 more are held by open checkouts.",
    );
  });

  it("has its own words for nothing sold", () => {
    expect(text(saleSentence({ title: TITLE, sold: 0, left: 150, held: 0 }))).toBe(
      "No ticket is sold for Form:at 004 yet. 150 are on sale online.",
    );
  });

  it("has no figure when it couldn't be read", () => {
    expect(text(saleSentence(null))).toBe("The sale couldn't be read just now.");
  });
});

describe("moneySentence", () => {
  it("adds online and door, and names each", () => {
    const door = { cash: taking(26, 31_200), card: taking(15, 18_000) };
    expect(text(moneySentence(money(149_000, door)))).toBe(
      "£1,982 in all: £1,490 from tickets sold online and £492 at the door.",
    );
  });

  it("gives only the online money, never a total, for a night with no door numbers", () => {
    const sentence = text(moneySentence(money(149_000, null)));
    expect(sentence).toBe("£1,490 from tickets sold online. The door numbers are unavailable.");
    expect(sentence).not.toMatch(/in all/);
  });

  it("says nothing was taken at the door when the door has no sale", () => {
    const door = { cash: taking(0, 0), card: taking(0, 0) };
    expect(text(moneySentence(money(3_000, door)))).toBe(
      "£30 from tickets sold online, and nothing was taken at the door.",
    );
  });

  it("names the door alone when nothing was paid online", () => {
    const door = { cash: taking(2, 2_400), card: taking(0, 0) };
    expect(text(moneySentence(money(0, door)))).toBe(
      "£24 taken at the door. No ticket was paid for online.",
    );
  });

  it("has its own words for no money at all", () => {
    const door = { cash: taking(0, 0), card: taking(0, 0) };
    expect(text(moneySentence(money(0, door)))).toBe("Nothing has been paid for this night yet.");
    expect(text(moneySentence(money(0, null)))).toBe(
      "No ticket has been paid for online yet. The door numbers are unavailable.",
    );
  });

  it("has no figure when it couldn't be read", () => {
    expect(text(moneySentence(null))).toBe("The money couldn't be read just now.");
  });
});

describe("soldSentence", () => {
  const days = (counts: number[]) => ({
    days: counts.map((tickets, index) => ({
      day: `2026-12-${String(index + 1).padStart(2, "0")}`,
      tickets,
    })),
    marks: [],
    tickets: counts.reduce((total, tickets) => total + tickets, 0),
  });

  it("gives the share sold in the last 4 days and the best day", () => {
    // 40 tickets; the last four days hold 4 + 6 + 2 + 8 = 20.
    expect(text(soldSentence(days([10, 10, 4, 6, 2, 8]), true))).toBe(
      "50% of the 40 tickets were sold in the last 4 days before the night. The best day was Tue 1 Dec, with 10.",
    );
  });

  it("speaks of a sale that is still open as so far", () => {
    expect(text(soldSentence(days([10, 10, 4, 6, 2, 8]), false))).toBe(
      "40 tickets sold so far, 50% of them in the last 4 days. The best day was Tue 1 Dec, with 10.",
    );
  });

  it("gives no share for a sale of 4 days or fewer", () => {
    expect(text(soldSentence(days([5, 20]), true))).toBe(
      "25 tickets were sold. The best day was Wed 2 Dec, with 20.",
    );
  });

  it("gives only the count under 20 tickets", () => {
    expect(text(soldSentence(days([3, 0, 0, 0, 0, 16]), true))).toBe(
      "19 tickets were sold: too few to say when people buy.",
    );
    expect(text(soldSentence(days([1]), false))).toBe(
      "1 ticket sold so far: too few to say when people buy.",
    );
  });

  it("has its own words for no ticket sold", () => {
    expect(text(soldSentence({ days: [], marks: [], tickets: 0 }, false))).toBe(
      "No ticket has been paid for yet.",
    );
    expect(text(soldSentence({ days: [], marks: [], tickets: 0 }, true))).toBe(
      "No ticket was paid for online.",
    );
  });

  it("has no figure when it couldn't be read", () => {
    expect(text(soldSentence(null, true))).toBe("The sale days couldn't be read just now.");
  });
});

describe("cameInSentence", () => {
  const slots = (counts: number[], starts: string[]) => ({
    slots: counts.map((people, index) => ({ start: starts[index] ?? "", people })),
    people: counts.reduce((total, people) => total + people, 0),
  });

  it("names the busiest half hour and the share in by its end", () => {
    // 11 + 24 + 46 = 81 of 164 by 00:30.
    const cameIn = slots(
      [11, 24, 46, 38, 23, 13, 6, 3],
      ["23:00", "23:30", "00:00", "00:30", "01:00", "01:30", "02:00", "02:30"],
    );
    expect(text(cameInSentence(cameIn))).toBe(
      "The busiest half hour was 00:00 to 00:30, with 46 people. By 00:30, 49% of everyone who came was in.",
    );
  });

  it("wraps the end of a half hour that starts at 23:30", () => {
    expect(text(cameInSentence(slots([5, 20], ["23:00", "23:30"])))).toBe(
      "The busiest half hour was 23:30 to 00:00, with 20 people. By 00:00, 100% of everyone who came was in.",
    );
  });

  it("gives only the count under 20 people", () => {
    expect(text(cameInSentence(slots([1], ["23:00"])))).toBe(
      "1 person came in: too few to say when.",
    );
    expect(text(cameInSentence(slots([9, 10], ["23:00", "23:30"])))).toBe(
      "19 people came in: too few to say when.",
    );
  });

  it("has its own words for nobody", () => {
    expect(text(cameInSentence({ slots: [], people: 0 }))).toBe(
      "Nobody is recorded coming in at this night.",
    );
  });

  it("has no figure when it couldn't be read", () => {
    expect(text(cameInSentence(null))).toBe("The times people came in couldn't be read just now.");
  });
});

describe("repeatSentence", () => {
  it("counts the buyers who had bought before", () => {
    expect(text(repeatSentence({ kind: "counted", buyers: 90, repeated: 31 }, TITLE))).toBe(
      "31 of the 90 buyers of Form:at 004 had also bought for an earlier night.",
    );
  });

  it("says none when nobody had", () => {
    expect(text(repeatSentence({ kind: "counted", buyers: 90, repeated: 0 }, TITLE))).toBe(
      "None of the 90 buyers of Form:at 004 had bought for an earlier night.",
    );
  });

  it("speaks of one buyer as the only one", () => {
    expect(text(repeatSentence({ kind: "counted", buyers: 1, repeated: 1 }, TITLE))).toBe(
      "The only buyer of Form:at 004 had also bought for an earlier night.",
    );
    expect(text(repeatSentence({ kind: "counted", buyers: 1, repeated: 0 }, TITLE))).toBe(
      "The only buyer of Form:at 004 had not bought for an earlier night.",
    );
  });

  it("has its own words for a night with no buyer", () => {
    expect(text(repeatSentence({ kind: "counted", buyers: 0, repeated: 0 }, TITLE))).toBe(
      "Form:at 004 has no buyer yet.",
    );
  });

  it("explains the first night instead of counting", () => {
    expect(text(repeatSentence({ kind: "first" }, TITLE))).toBe(
      "No earlier night has buyers to compare with: Form:at 004 is the first one sold through the site. The answer appears with the next night.",
    );
  });

  it("has no figure when it couldn't be read", () => {
    expect(text(repeatSentence(null, TITLE))).toBe("The buyers couldn't be read just now.");
  });
});

describe("NIGHT_HOW_TO_READ", () => {
  it("says the money is before fees and leaves refunded orders out", () => {
    expect(NIGHT_HOW_TO_READ.money).toMatch(/before Stripe and the card reader take their fees/);
    expect(NIGHT_HOW_TO_READ.money).toMatch(/Refunded orders are left out/);
  });

  it("never uses the words kept for other things", () => {
    for (const note of Object.values(NIGHT_HOW_TO_READ)) {
      expect(note).not.toMatch(/arrival|entry|entries|visitor/i);
    }
  });
});
