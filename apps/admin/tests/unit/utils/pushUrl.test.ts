import { describe, expect, it } from "vitest";
import { tagPushUrl } from "~/utils/pushUrl";

describe("tagPushUrl", () => {
  it("tags a path inside the site", () => {
    expect(tagPushUrl("/sets/x")).toBe("/sets/x?ref=push");
    expect(tagPushUrl("/sets/x?t=3")).toBe("/sets/x?t=3&ref=push");
  });

  it("tags a full address of the site", () => {
    expect(tagPushUrl("https://formatglasgow.com/events/y")).toBe(
      "https://formatglasgow.com/events/y?ref=push",
    );
    expect(tagPushUrl("https://www.formatglasgow.com/")).toBe(
      "https://www.formatglasgow.com/?ref=push",
    );
  });

  it("leaves an address that already has a tag", () => {
    expect(tagPushUrl("/sets/x?ref=ig-story")).toBe("/sets/x?ref=ig-story");
  });

  it("leaves an address outside the site, and one that only looks like the site", () => {
    expect(tagPushUrl("https://ra.co/events/1")).toBe("https://ra.co/events/1");
    expect(tagPushUrl("https://formatglasgow.com.evil.test/")).toBe(
      "https://formatglasgow.com.evil.test/",
    );
    expect(tagPushUrl("//evil.test/x")).toBe("//evil.test/x");
  });

  it("gives a push with no address the site's home, tagged", () => {
    expect(tagPushUrl(undefined)).toBe("/?ref=push");
  });
});
