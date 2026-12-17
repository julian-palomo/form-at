import { beforeEach, describe, expect, it } from "vitest";
import { applyUiSoundsFlagFromUrl, uiSoundsOn } from "~/utils/uiSoundsFlag";

beforeEach(() => localStorage.clear());

describe("uiSoundsFlag", () => {
  it("is on by default", () => {
    expect(uiSoundsOn()).toBe(true);
  });

  it("goes silent with ?sounds=off, and the choice outlives the page", () => {
    applyUiSoundsFlagFromUrl("?sounds=off");
    expect(uiSoundsOn()).toBe(false);
    // A later visit without the flag in the address keeps it.
    applyUiSoundsFlagFromUrl("");
    expect(uiSoundsOn()).toBe(false);
  });

  it("comes back with ?sounds=on", () => {
    applyUiSoundsFlagFromUrl("?sounds=off");
    applyUiSoundsFlagFromUrl("?sounds=on");
    expect(uiSoundsOn()).toBe(true);
  });

  it("is silent for everyone when the switch is off, whatever a device chose", () => {
    expect(uiSoundsOn(false)).toBe(false);
    applyUiSoundsFlagFromUrl("?sounds=on");
    expect(uiSoundsOn(false)).toBe(false);
  });
});
