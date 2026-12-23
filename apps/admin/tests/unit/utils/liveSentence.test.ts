import { describe, expect, it } from "vitest";
import { fmtAgo, fmtListened, liveSentence } from "~/utils/liveSentence";

const text = (...args: Parameters<typeof liveSentence>) =>
  liveSentence(...args)
    .map((part) => part.text)
    .join("");

describe("liveSentence", () => {
  const lastStoredAt = 1_000_000;
  it.each([
    [2, 60_000, "2 listens are going on now. The last one was stored 1 minute ago."],
    [1, 5000, "1 listen is going on now. The last one was stored 5 seconds ago."],
    [0, 7_200_000, "Nobody is listening right now. The last listen was stored 2 hours ago."],
  ])("with %i going on", (goingOn, ago, sentence) => {
    expect(text({ goingOn, lastStoredAt }, lastStoredAt + ago)).toBe(sentence);
  });

  it("has words for no listen ever and for a read that failed, with no figure", () => {
    expect(text({ goingOn: 0, lastStoredAt: null }, 0)).toBe("Nothing has been listened to yet.");
    expect(text(null, 0)).toBe("What is going on now couldn't be read.");
  });
});

it.each([
  [-50, "0 seconds ago"],
  [1000, "1 second ago"],
  [59_999, "59 seconds ago"],
  [3_599_999, "59 minutes ago"],
  [3_600_000, "1 hour ago"],
  [172_800_000, "2 days ago"],
])("%i ms is %s", (ms, text) => {
  expect(fmtAgo(ms)).toBe(text);
});

it("shows minutes under an hour and hours from there on", () => {
  expect([0, 720, 3600, 8640].map(fmtListened)).toEqual(["0 min", "12 min", "1.0 h", "2.4 h"]);
});
