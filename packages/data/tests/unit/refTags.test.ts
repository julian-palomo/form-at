import { describe, expect, it } from "vitest";
import { REF_TAGS, withRef } from "~/refTags";

describe("REF_TAGS", () => {
  it("names each tag once", () => {
    const tags = REF_TAGS.map((t) => t.tag);
    expect(new Set(tags).size).toBe(tags.length);
  });

  it("says for every tag what it is and where its link goes", () => {
    for (const t of REF_TAGS) {
      expect(t.label.length, t.tag).toBeGreaterThan(0);
      expect(t.where.length, t.tag).toBeGreaterThan(0);
    }
  });

  it("holds the tags posted by hand and the ones the app adds", () => {
    const by = (who: "hand" | "app") => REF_TAGS.filter((t) => t.by === who).map((t) => t.tag);
    expect(by("hand")).toEqual([
      "ig-bio",
      "ig-story",
      "ig-ad",
      "ig-dm",
      "wa-community",
      "wa-ravers",
      "wa-friends",
      "ra",
      "qr-poster",
      "qr-sticker",
      "dj-julz",
      "dj-hubey",
      "dj-til",
    ]);
    expect(by("app")).toEqual([
      "share-copy",
      "share-apps",
      "share-wa",
      "share-tg",
      "dj-story",
      "story",
      "email",
      "push",
      "calendar",
    ]);
  });
});

describe("withRef", () => {
  it("adds the tag to an address with no query", () => {
    expect(withRef("https://formatglasgow.com/sets/abc", "share-wa")).toBe(
      "https://formatglasgow.com/sets/abc?ref=share-wa",
    );
  });

  it("keeps the query an address already has", () => {
    expect(withRef("https://formatglasgow.com/sets/abc?t=90", "story")).toBe(
      "https://formatglasgow.com/sets/abc?t=90&ref=story",
    );
  });

  it("puts the tag before a fragment", () => {
    expect(withRef("https://formatglasgow.com/events/x#lineup", "calendar")).toBe(
      "https://formatglasgow.com/events/x?ref=calendar#lineup",
    );
  });

  it("works on a path inside the site", () => {
    expect(withRef("/sets/abc", "push")).toBe("/sets/abc?ref=push");
    expect(withRef("/sets/abc?t=3", "push")).toBe("/sets/abc?t=3&ref=push");
    expect(withRef("/", "email")).toBe("/?ref=email");
  });

  it("leaves an address that already has a tag as it is", () => {
    expect(withRef("https://formatglasgow.com/?ref=ig-bio", "push")).toBe(
      "https://formatglasgow.com/?ref=ig-bio",
    );
    expect(withRef("/sets/abc?t=3&ref=story#x", "push")).toBe("/sets/abc?t=3&ref=story#x");
  });

  it("doesn't take a parameter that only ends in ref for a tag", () => {
    expect(withRef("/sets/abc?href=1", "push")).toBe("/sets/abc?href=1&ref=push");
  });
});
