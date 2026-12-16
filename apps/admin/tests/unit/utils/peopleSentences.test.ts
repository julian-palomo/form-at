import { describe, expect, it } from "vitest";
import type { Part } from "~/utils/overviewSentences";
import { comeBackSentence, installSentence, pushAskSentence } from "~/utils/peopleSentences";

const text = (parts: Part[]) => parts.map((part) => part.text).join("");
const weeks = (before: number, last: number) => [
  ...Array.from({ length: 28 }, (_, i) => (i === 0 ? before : 0)),
  ...Array.from({ length: 28 }, (_, i) => (i === 0 ? last : 0)),
];

describe("installSentence", () => {
  it("gives the installs, the offers and the not-nows, each as its own count", () => {
    expect(text(installSentence({ offered: 96, notNow: 21, installed: 6 }))).toBe(
      "The app was installed 6 times in the last 4 weeks. Installing was offered 96 times, and an install window was closed with not now 21 times.",
    );
  });

  it("says once for one", () => {
    expect(text(installSentence({ offered: 1, notNow: 1, installed: 1 }))).toBe(
      "The app was installed once in the last 4 weeks. Installing was offered once, and an install window was closed with not now once.",
    );
  });

  it("does not relate the not-nows to the offers when they are more", () => {
    const sentence = text(installSentence({ offered: 3, notNow: 8, installed: 0 }));
    expect(sentence).toBe(
      "No install was reported in the last 4 weeks. Installing was offered 3 times, and an install window was closed with not now 8 times.",
    );
    expect(sentence).not.toMatch(/of those|%/);
  });

  it("has its own words for no offers", () => {
    expect(text(installSentence({ offered: 0, notNow: 0, installed: 0 }))).toBe(
      "Installing was not offered in the last 4 weeks.",
    );
  });

  it("still gives installs and not-nows that came without an offer", () => {
    expect(text(installSentence({ offered: 0, notNow: 2, installed: 3 }))).toBe(
      "Installing was not offered in the last 4 weeks. The app was installed 3 times. An install window was closed with not now twice.",
    );
  });

  it("gives no figure when it couldn't be read", () => {
    const sentence = text(installSentence(null));
    expect(sentence).toBe("The installs couldn't be read just now.");
    expect(sentence).not.toMatch(/\d/);
  });
});

describe("pushAskSentence", () => {
  const devices = { today: 17, earlier: 12 };

  it("gives the yeses of the asks without a percentage under 10 asks, then the devices", () => {
    const sentence = text(pushAskSentence({ asked: 9, yes: 5, notNow: 3 }, devices));
    expect(sentence).toBe(
      "People said yes to push 5 of the 9 times we asked. 17 devices get a push today, 5 more than 28 days ago.",
    );
    expect(sentence).not.toContain("%");
  });

  it("adds the percentage from 10 asks", () => {
    expect(text(pushAskSentence({ asked: 10, yes: 6, notNow: 4 }, devices))).toContain(
      "People said yes to push 6 of the 10 times we asked, 60%.",
    );
  });

  it("has its own words for no asks", () => {
    expect(text(pushAskSentence({ asked: 0, yes: 0, notNow: 0 }, devices))).toBe(
      "We did not ask anyone about push in the last 4 weeks. 17 devices get a push today, 5 more than 28 days ago.",
    );
  });

  it("says fewer, the same, and one device", () => {
    const asks = { asked: 0, yes: 0, notNow: 0 };
    expect(text(pushAskSentence(asks, { today: 10, earlier: 12 }))).toContain(
      "10 devices get a push today, 2 fewer than 28 days ago.",
    );
    expect(text(pushAskSentence(asks, { today: 12, earlier: 12 }))).toContain(
      "12 devices get a push today, the same as 28 days ago.",
    );
    expect(text(pushAskSentence(asks, { today: 1, earlier: 0 }))).toContain(
      "1 device gets a push today, 1 more than 28 days ago.",
    );
  });

  it("gives the asks alone when the devices couldn't be read", () => {
    expect(text(pushAskSentence({ asked: 9, yes: 5, notNow: 3 }, null))).toBe(
      "People said yes to push 5 of the 9 times we asked. The devices that get a push couldn't be read just now.",
    );
  });

  it("gives the devices alone when the asks couldn't be read", () => {
    expect(text(pushAskSentence(null, devices))).toBe(
      "The answers to our question about push couldn't be read just now. 17 devices get a push today, 5 more than 28 days ago.",
    );
  });

  it("gives no figure when neither could be read", () => {
    const sentence = text(pushAskSentence(null, null));
    expect(sentence).toBe("The push numbers couldn't be read just now.");
    expect(sentence).not.toMatch(/\d/);
  });
});

describe("comeBackSentence", () => {
  it("compares the opens of the last four weeks with the four before", () => {
    expect(text(comeBackSentence(weeks(94, 152)))).toBe(
      "The installed app was opened 152 times in the last 4 weeks, 62% more than the 4 before.",
    );
  });

  it("says less, and once", () => {
    expect(text(comeBackSentence(weeks(4, 1)))).toBe(
      "The installed app was opened once in the last 4 weeks, 75% less than the 4 before.",
    );
  });

  it("has its own words for no opens", () => {
    expect(text(comeBackSentence(weeks(12, 0)))).toBe(
      "The installed app was not opened in the last 4 weeks. It was opened 12 times in the 4 before.",
    );
    expect(text(comeBackSentence(weeks(0, 0)))).toBe(
      "The installed app was not opened in these eight weeks.",
    );
  });

  it("gives no percentage when the four before had no opens", () => {
    expect(text(comeBackSentence(weeks(0, 7)))).toBe(
      "The installed app was opened 7 times in the last 4 weeks. It was not opened in the 4 before.",
    );
  });

  it("gives no figure when it couldn't be read", () => {
    const sentence = text(comeBackSentence(null));
    expect(sentence).toBe("The app opens couldn't be read just now.");
    expect(sentence).not.toMatch(/\d/);
  });
});
