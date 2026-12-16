// @vitest-environment node
import { REF_TAGS } from "@form-at/data/refTags";
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { HAND_TAGS, destinations, qrSvg, taggedLink } from "~/utils/taggedLink";

const SITE = "https://formatglasgow.com";

describe("destinations", () => {
  it("offers the four sections first, then every event, set and DJ", () => {
    const all = destinations();
    expect(all.slice(0, 4).map((d) => d.path)).toEqual(["/", "/events", "/sets", "/djs"]);
    for (const group of ["events", "sets", "djs"]) {
      expect(
        all.some((d) => d.group === group),
        group,
      ).toBe(true);
    }
  });

  it("gives each one its own path inside the site and a label", () => {
    const all = destinations();
    expect(new Set(all.map((d) => d.path)).size).toBe(all.length);
    for (const d of all) {
      expect(d.path, d.label).toMatch(/^\//);
      expect(d.label.length, d.path).toBeGreaterThan(0);
    }
  });
});

describe("HAND_TAGS", () => {
  it("holds every tag posted by hand and none the app adds", () => {
    expect(HAND_TAGS.map((t) => t.tag)).toEqual(
      REF_TAGS.filter((t) => t.by === "hand").map((t) => t.tag),
    );
    expect(HAND_TAGS.length).toBeGreaterThan(0);
  });
});

describe("taggedLink", () => {
  it("builds the full address for every destination and every place", () => {
    for (const d of destinations()) {
      for (const t of HAND_TAGS) {
        expect(taggedLink(d.path, t.tag)).toBe(`${SITE}${d.path}?ref=${t.tag}`);
      }
    }
  });

  it("keeps a query the destination already has", () => {
    expect(taggedLink("/sets?x=1", "qr-poster")).toBe(`${SITE}/sets?x=1&ref=qr-poster`);
  });
});

// The file someone downloads and prints. Its modules are read back out of
// the SVG text itself, turned into pixels the way a camera frame arrives,
// and decoded with the decoder the door uses.
describe("qrSvg", () => {
  const PIXELS_PER_MODULE = 4;

  function decode(svg: string): string | undefined {
    const size = Number(svg.match(/viewBox="0 0 (\d+) \d+"/)?.[1]);
    const d = svg.match(/<path d="([^"]+)"/)?.[1] ?? "";
    const dark = new Set([...d.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => `${m[1]},${m[2]}`));
    const px = size * PIXELS_PER_MODULE;
    const data = new Uint8ClampedArray(px * px * 4);
    for (let y = 0; y < px; y++) {
      for (let x = 0; x < px; x++) {
        const isDark = dark.has(
          `${Math.floor(x / PIXELS_PER_MODULE)},${Math.floor(y / PIXELS_PER_MODULE)}`,
        );
        const i = (y * px + x) * 4;
        data.fill(isDark ? 0 : 255, i, i + 3);
        data[i + 3] = 255;
      }
    }
    return jsQR(data, px, px)?.data;
  }

  it.each([
    taggedLink("/", "qr-sticker"),
    taggedLink("/events/format-004", "qr-poster"),
    taggedLink("/sets?x=1", "ig-bio"),
  ])("encodes exactly the link it was given: %s", (link) => {
    expect(decode(qrSvg(link))).toBe(link);
  });

  it("is a file a program can open on its own: sized, white behind black", () => {
    const svg = qrSvg(taggedLink("/", "qr-poster"));
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(svg).toMatch(/ width="\d+" height="\d+"/);
    expect(svg).toContain('fill="#fff"');
    expect(svg).toContain('fill="#000"');
  });
});
