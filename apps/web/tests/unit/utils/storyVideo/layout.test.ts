import { describe, expect, it } from "vitest";
import {
  APPROVED_INK,
  ARTWORK,
  ARTWORK_COLON,
  BACKGROUND,
  COLORS,
  EXCERPT,
  EXCERPT_BARS,
  FRAME,
  META,
  META_SIZE,
  PILL,
  SAFE_ZONE,
  SITE,
  SPECTRUM_STRIP,
  TEXT_SM,
  TEXT_XS,
  TIMELINE,
  TITLE,
  WORDMARK,
  WORDMARK_HEIGHT,
  backgroundColonRect,
  backgroundRect,
  barRow,
  coverCrop,
} from "~/utils/storyVideo/layout";

// Relationships the approved layout depends on. Each one can break from an
// edit to a single constant that looks harmless on its own.

const order = [
  "wordmark",
  "artwork",
  "title",
  "meta",
  "excerpt",
  "pill",
  "timeline",
  "site",
] as const;

describe("story video layout", () => {
  it("keeps every meaningful element inside the safe zone", () => {
    for (const name of order) {
      const [top, bottom] = APPROVED_INK[name];
      expect(top, name).toBeGreaterThanOrEqual(SAFE_ZONE.top);
      expect(bottom, name).toBeLessThanOrEqual(SAFE_ZONE.bottom);
    }
  });

  it("stacks the elements top to bottom, none overlapping the next", () => {
    for (let i = 1; i < order.length; i++) {
      const above = order[i - 1] as (typeof order)[number];
      const below = order[i] as (typeof order)[number];
      expect(APPROVED_INK[below][0], `${above} → ${below}`).toBeGreaterThan(APPROVED_INK[above][1]);
    }
  });

  it("closes with the site, small, under the timeline and above Instagram's bottom zone", () => {
    expect(APPROVED_INK.site[0]).toBeGreaterThan(APPROVED_INK.timeline[1]);
    expect(APPROVED_INK.site[1]).toBeLessThanOrEqual(SAFE_ZONE.bottom);
    expect(SITE.size).toBeLessThan(META.size);
  });

  it("draws the line under the title about 15–20% bigger than text-sm", () => {
    expect(META.size).toBe(META_SIZE);
    expect(META.size / TEXT_SM).toBeGreaterThanOrEqual(1.15);
    expect(META.size / TEXT_SM).toBeLessThanOrEqual(1.2);
    expect(META.weight).toBe(400);
    expect(TITLE.weight).toBe(700);
  });

  it("keeps DJ name → meta clearly tighter than artwork → DJ name, so they read as one block", () => {
    const artToTitle = APPROVED_INK.title[0] - APPROVED_INK.artwork[1];
    const titleToMeta = APPROVED_INK.meta[0] - APPROVED_INK.title[1];
    expect(titleToMeta).toBeLessThan(artToTitle);
  });

  it("keeps the tallest spectrum bar its clearance below the timeline", () => {
    const spectrumTop = SPECTRUM_STRIP.baselineY - SPECTRUM_STRIP.maxHeight;
    expect(spectrumTop - APPROVED_INK.timeline[1]).toBeGreaterThanOrEqual(SPECTRUM_STRIP.clearance);
  });

  // APPROVED_INK is a hand-recorded measurement and the constants are what
  // the renderer draws from. These two keep them describing the same frame:
  // move the artwork without updating the table and the invariants above
  // would be checking a layout nobody draws.
  it("keeps the measured boxes in step with the constants that draw them", () => {
    expect(APPROVED_INK.wordmark).toEqual([WORDMARK.y, WORDMARK.y + WORDMARK_HEIGHT]);
    expect(APPROVED_INK.artwork).toEqual([ARTWORK.y, ARTWORK.y + ARTWORK.size]);
    expect(APPROVED_INK.excerpt).toEqual([EXCERPT.y, EXCERPT.y + EXCERPT.height]);
    expect(APPROVED_INK.pill).toEqual([PILL.bottomY - PILL.height, PILL.bottomY]);
    expect(APPROVED_INK.timeline).toEqual([
      TIMELINE.y - TIMELINE.markerOverhang,
      TIMELINE.y + TIMELINE.height + TIMELINE.markerOverhang,
    ]);
  });

  it("keeps each text baseline inside its measured ink box", () => {
    for (const [name, baseline] of [
      ["title", TITLE.baselineY],
      ["meta", META.baselineY],
      ["site", SITE.baselineY],
    ] as const) {
      const [top, bottom] = APPROVED_INK[name];
      expect(baseline, name).toBeGreaterThan(top);
      expect(baseline, name).toBeLessThanOrEqual(bottom);
    }
  });

  it("scales the player's sizes from a 390px viewport", () => {
    expect([EXCERPT_BARS.width, EXCERPT_BARS.gap]).toEqual([8, 3]);
    expect([TEXT_XS, TEXT_SM]).toEqual([33, 39]);
    expect(ARTWORK.radius).toBe(11);
  });
});

describe("coverCrop", () => {
  it("takes a centred square from a square source, untouched", () => {
    expect(coverCrop(1080, 1080, 0.35)).toEqual({ x: 0, y: 0, width: 1080, height: 1080 });
  });

  it("crops a portrait photo to its full width, at the focus", () => {
    // 1080×1440 at 0.35: the square's centre wants to be at 504, so it starts at -36 → 0.
    expect(coverCrop(1080, 1440, 0.35)).toEqual({ x: 0, y: 0, width: 1080, height: 1080 });
    // 1080×1620 at 0.35: centre at 567, so the square starts at 27.
    expect(coverCrop(1080, 1620, 0.35)).toEqual({ x: 0, y: 27, width: 1080, height: 1080 });
  });

  it("crops a 4:5 artwork around its middle, never stretching it", () => {
    expect(coverCrop(4500, 5625, 0.5)).toEqual({ x: 0, y: 562.5, width: 4500, height: 4500 });
  });

  it("crops a landscape source across, centred", () => {
    expect(coverCrop(4482, 3524, 0.5)).toEqual({ x: 479, y: 0, width: 3524, height: 3524 });
  });

  it("never reads past the bottom, however low the focus", () => {
    const crop = coverCrop(1000, 3000, 1);
    expect(crop.y + crop.height).toBe(3000);
  });
});

// The background artwork has to cover the whole frame and keep the colon
// behind the card, at the aspect ratios in the catalogue: 4:5 (002, 003)
// and Seafield's landscape.
describe("background artwork placement", () => {
  const card = { left: (FRAME.width - ARTWORK.size) / 2, top: ARTWORK.y, size: ARTWORK.size };

  for (const [name, aspect] of [
    ["4:5", 4 / 5],
    ["Seafield, 4482×3524", 4482 / 3524],
  ] as const) {
    it(`covers the whole frame (${name})`, () => {
      const bg = backgroundRect(aspect);
      expect(bg.x).toBeLessThanOrEqual(0);
      expect(bg.y).toBeLessThanOrEqual(0);
      expect(bg.x + bg.width).toBeGreaterThanOrEqual(FRAME.width);
      expect(bg.y + bg.height).toBeGreaterThanOrEqual(FRAME.height);
    });
  }

  it("puts the colon entirely behind the card", () => {
    const colon = backgroundColonRect(4 / 5);
    expect(colon.x).toBeGreaterThanOrEqual(card.left);
    expect(colon.x + colon.width).toBeLessThanOrEqual(card.left + card.size);
    expect(colon.y).toBeGreaterThanOrEqual(card.top);
    expect(colon.y + colon.height).toBeLessThanOrEqual(card.top + card.size);
  });

  // Upright, the colon sits low in the artwork (60–75% down), so an artwork
  // placed to hide it ends well above the frame's bottom at any size where
  // the colon still fits behind the card. Flipping is what makes both hold.
  it("is mirrored, because upright the two constraints can't both hold", () => {
    expect(BACKGROUND.flipped).toBe(true);
    const colonMid = (ARTWORK_COLON.y[0] + ARTWORK_COLON.y[1]) / 2;
    const colonHeight = ARTWORK_COLON.y[1] - ARTWORK_COLON.y[0];
    const tallestHidingColon = ARTWORK.size / colonHeight;
    const shortestCoveringFrame = (FRAME.height - (ARTWORK.y + ARTWORK.size / 2)) / (1 - colonMid);
    expect(tallestHidingColon).toBeLessThan(shortestCoveringFrame);
  });
});

describe("barRow", () => {
  it("fits as many bars as end inside the width, and reports their ink", () => {
    // 8px bars, 3px gaps: 53 bars end at 53×11 − 3 = 580.
    expect(barRow(586, 8, 3)).toEqual({ count: 53, inkWidth: 580 });
    // A bar that would end exactly at the edge fits.
    expect(barRow(580, 8, 3)).toEqual({ count: 53, inkWidth: 580 });
  });

  it("has nothing to draw in a row narrower than one bar", () => {
    expect(barRow(5, 8, 3)).toEqual({ count: 0, inkWidth: 0 });
  });
});

// Chosen by contrast against the artwork background (docs/PWA_PROGRESS.md →
// "Story frame contrast on light artworks"). Pinned so a tidy-up back to
// the player's own values has to be deliberate.
describe("story frame contrast", () => {
  it("uses the lighter story purple, still darker than gold", () => {
    expect(COLORS.unplayed).toBe("#6b6bae");
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
      const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * lin(r ?? 0) + 0.7152 * lin(g ?? 0) + 0.0722 * lin(b ?? 0);
    };
    expect(luminance(COLORS.unplayed)).toBeLessThan(luminance(COLORS.played));
  });

  it("draws the timeline at 60% and a dark shadow under the excerpt bars", () => {
    expect(TIMELINE.color).toBe("rgba(203, 203, 203, 0.6)");
    expect(EXCERPT_BARS.shadowColor).toBe("rgba(22, 22, 21, 0.85)");
    expect(EXCERPT_BARS.shadowBlur).toBe(12);
  });

  // The pre-rendered bar canvases leave `pad` around the bars for the glow;
  // the shadow must fit in it too, or it's cut off square.
  it("keeps the shadow inside the bars' padding", () => {
    expect(EXCERPT_BARS.shadowBlur).toBeLessThanOrEqual(Math.ceil(EXCERPT_BARS.glowBlur * 2));
  });
});
