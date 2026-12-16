import { describe, expect, it } from "vitest";
import { linkMeasure, pushWindow } from "~/utils/pushWindow";

const HOUR = 3_600_000;
const at = (iso: string) => Date.parse(iso);

describe("pushWindow", () => {
  it("counts push opens over 48 whole hours from the hour of the send", () => {
    const sent = at("2026-12-20T10:20:00Z");
    const window = pushWindow(sent, null, at("2026-12-30T00:00:00Z"), null);
    expect(window.opensFromMs).toBe(at("2026-12-20T10:00:00Z"));
    expect(window.opensToMs).toBe(at("2026-12-22T10:00:00Z"));
    expect(window.listensToMs).toBe(sent + 48 * HOUR);
    expect(window.beforeFromMs).toBe(sent - 48 * HOUR);
    expect(window.open).toBe(false);
    expect(window.hours).toBe(48);
  });

  it("ends at the hour of the next push when that comes first", () => {
    const sent = at("2026-12-20T10:00:00Z");
    const next = at("2026-12-20T14:20:00Z");
    const window = pushWindow(sent, next, at("2026-12-30T00:00:00Z"), next);
    expect(window.opensToMs).toBe(at("2026-12-20T14:00:00Z"));
    expect(window.listensToMs).toBe(next);
    expect(window.beforeFromMs).toBe(sent - (next - sent));
    expect(window.open).toBe(false);
    expect(window.hours).toBe(4);
  });

  it("keeps counting push opens past a next push that stores none, up to the next that does", () => {
    const sent = at("2026-12-20T10:00:00Z");
    const untagged = at("2026-12-20T14:20:00Z");
    const tagged = at("2026-12-21T09:30:00Z");
    const now = at("2026-12-30T00:00:00Z");
    expect(pushWindow(sent, untagged, now, tagged).opensToMs).toBe(at("2026-12-21T09:00:00Z"));
    expect(pushWindow(sent, untagged, now, null).opensToMs).toBe(at("2026-12-22T10:00:00Z"));
    expect(pushWindow(sent, untagged, now, tagged).listensToMs).toBe(untagged);
  });

  it("is open, and ends now for listens, while the 48 hours run", () => {
    const sent = at("2026-12-20T10:20:00Z");
    const now = at("2026-12-20T16:20:00Z");
    const window = pushWindow(sent, null, now, null);
    expect(window.open).toBe(true);
    expect(window.listensToMs).toBe(now);
    expect(window.beforeFromMs).toBe(sent - 6 * HOUR);
    expect(window.hours).toBe(6);
  });

  it("has no hours of its own when the next push is sent within the same hour", () => {
    const next = at("2026-12-20T10:40:00Z");
    const window = pushWindow(at("2026-12-20T10:05:00Z"), next, at("2026-12-30T00:00:00Z"), next);
    expect(window.opensToMs).toBe(window.opensFromMs);
  });
});

describe("linkMeasure", () => {
  it("is measurable when the link leads to the site and carries the push tag", () => {
    expect(linkMeasure("/?ref=push")).toBe("yes");
    expect(linkMeasure("/sets/x?t=3&ref=push")).toBe("yes");
    expect(linkMeasure("https://formatglasgow.com/events/y?ref=push")).toBe("yes");
  });

  it("names a push with no link", () => {
    expect(linkMeasure(null)).toBe("no-link");
    expect(linkMeasure("")).toBe("no-link");
  });

  it("names a link outside the site, tagged or not", () => {
    expect(linkMeasure("https://ra.co/events/1")).toBe("outside-link");
    expect(linkMeasure("https://formatglasgow.com.evil.test/?ref=push")).toBe("outside-link");
    expect(linkMeasure("//evil.test/x?ref=push")).toBe("outside-link");
    expect(linkMeasure("not a link")).toBe("outside-link");
  });

  it("names a site link with no tag", () => {
    expect(linkMeasure("/sets/x")).toBe("untagged");
    expect(linkMeasure("https://www.formatglasgow.com/")).toBe("untagged");
  });

  it("names a site link that carries another tag", () => {
    expect(linkMeasure("/sets/x?ref=ig-bio")).toBe("other-tag");
  });
});
