import { describe, expect, it } from "vitest";
import { SOUND_GAP_MS, mayPlay } from "~/utils/soundGate";

const clear = { interacted: true, playing: false, lastAt: Number.NEGATIVE_INFINITY, now: 1000 };

describe("mayPlay", () => {
  it("lets a sound through when nothing holds it back", () => {
    expect(mayPlay(clear)).toBe(true);
  });

  it("never sounds while a set plays", () => {
    expect(mayPlay({ ...clear, playing: true })).toBe(false);
  });

  it("never sounds before the first tap or key", () => {
    expect(mayPlay({ ...clear, interacted: false })).toBe(false);
  });

  it("never sounds within 120ms of the last one", () => {
    expect(mayPlay({ ...clear, lastAt: clear.now - SOUND_GAP_MS + 1 })).toBe(false);
    expect(mayPlay({ ...clear, lastAt: clear.now - SOUND_GAP_MS })).toBe(true);
  });
});
