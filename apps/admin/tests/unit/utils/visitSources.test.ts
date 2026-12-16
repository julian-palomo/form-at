import { describe, expect, it } from "vitest";
import type { Part } from "~/utils/overviewSentences";
import { overviewPeriod } from "~/utils/period";
import { sourceName, sourcesLine, sourcesWindow, toSourceList } from "~/utils/visitSources";

const NOW = new Date("2026-12-16T12:00:00Z");
const period = overviewPeriod(NOW);
const DAY = 86_400_000;
const text = (parts: Part[]) => parts.map((part) => part.text).join("");
const strongs = (parts: Part[]) => parts.filter((part) => part.strong).map((part) => part.text);

describe("sourcesWindow", () => {
  it("is the last four weeks when counting started before them", () => {
    expect(sourcesWindow(period, period.midMs - DAY, NOW.getTime())).toEqual({
      fromMs: period.midMs,
      toMs: period.endMs,
      kind: "whole",
    });
    expect(sourcesWindow(period, period.midMs, NOW.getTime()).kind).toBe("whole");
  });

  it("starts at the first arrival when counting started inside them, a whole week ago or more", () => {
    const first = period.endMs - 7 * DAY;
    expect(sourcesWindow(period, first, NOW.getTime())).toEqual({
      fromMs: first,
      toMs: period.endMs,
      kind: "since",
    });
  });

  it("runs from the first arrival to now while no whole week has been counted", () => {
    const first = period.endMs - 7 * DAY + 1;
    expect(sourcesWindow(period, first, NOW.getTime())).toEqual({
      fromMs: first,
      toMs: NOW.getTime(),
      kind: "soFar",
    });
    const today = NOW.getTime() - 3_600_000;
    expect(sourcesWindow(period, today, NOW.getTime()).kind).toBe("soFar");
  });

  it("is an empty so-far window when nothing was ever stored", () => {
    expect(sourcesWindow(period, null, NOW.getTime())).toEqual({
      fromMs: NOW.getTime(),
      toMs: NOW.getTime(),
      kind: "soFar",
    });
  });
});

describe("sourceName", () => {
  it("names a tag of the official list by its label", () => {
    expect(sourceName("ig-bio", null)).toBe("Instagram bio");
  });

  it("names a tag outside the list by the tag itself", () => {
    expect(sourceName("flyer-jan", null)).toBe("flyer-jan");
  });

  it("names an arrival with no tag by the host that linked, without www.", () => {
    expect(sourceName(null, "www.ra.co")).toBe("ra.co");
    expect(sourceName(null, "l.instagram.com")).toBe("l.instagram.com");
  });

  it("names an arrival with a tag and a host by its tag", () => {
    expect(sourceName("wa-community", "l.instagram.com")).toBe("WhatsApp community");
  });

  it("names an arrival with neither Direct", () => {
    expect(sourceName(null, null)).toBe("Direct");
  });
});

describe("toSourceList", () => {
  it("sums rows of the same name and puts the most first", () => {
    expect(
      toSourceList([
        { ref: null, referrer_host: "ra.co", n: 2 },
        { ref: "ig-bio", referrer_host: null, n: 5 },
        { ref: "ig-bio", referrer_host: "l.instagram.com", n: 4 },
        { ref: null, referrer_host: "www.ra.co", n: 1 },
        { ref: null, referrer_host: null, n: 7 },
      ]),
    ).toEqual([
      { label: "Instagram bio", count: 9 },
      { label: "Direct", count: 7 },
      { label: "ra.co", count: 3 },
    ]);
  });

  it("keeps six and sums the rest as Other, last", () => {
    const rows = Array.from({ length: 9 }, (_, index) => ({
      ref: `tag-${index}`,
      referrer_host: null,
      n: 20 - index,
    }));
    const list = toSourceList(rows);
    expect(list).toHaveLength(7);
    expect(list[5]).toEqual({ label: "tag-5", count: 15 });
    expect(list[6]).toEqual({ label: "Other", count: 14 + 13 + 12 });
  });

  it("is empty for no rows", () => {
    expect(toSourceList([])).toEqual([]);
  });
});

describe("sourcesLine", () => {
  const two = [
    { label: "Instagram bio", count: 9 },
    { label: "Direct", count: 7 },
    { label: "Other", count: 30 },
  ];

  it("names the first two sources, never Other", () => {
    const parts = sourcesLine({ sources: two, kind: "whole" });
    expect(text(parts)).toBe("Most arrivals come from Instagram bio, then Direct.");
    expect(strongs(parts)).toEqual(["Instagram bio", "Direct"]);
  });

  it("names the only source", () => {
    expect(text(sourcesLine({ sources: [{ label: "Direct", count: 3 }], kind: "soFar" }))).toBe(
      "Every arrival so far is Direct.",
    );
    expect(text(sourcesLine({ sources: [{ label: "Direct", count: 3 }], kind: "whole" }))).toBe(
      "Every arrival is Direct.",
    );
  });

  it("says there were none, in words that fit the window", () => {
    expect(text(sourcesLine({ sources: [], kind: "soFar" }))).toBe("No arrivals counted yet.");
    expect(text(sourcesLine({ sources: [], kind: "since" }))).toBe("No arrivals in this time.");
    expect(text(sourcesLine({ sources: [], kind: "whole" }))).toBe("No arrivals in this time.");
  });

  it("has no figure when the sources couldn't be read", () => {
    expect(text(sourcesLine(null))).toBe("Where arrivals come from couldn't be read just now.");
  });
});
