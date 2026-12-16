import { describe, expect, it } from "vitest";
import type { OfflineSetState } from "~/store/offlineSlice";
import { savedBytes, spaceLeft } from "~/utils/savedSpace";

const saved = (bytesTotal: number): OfflineSetState => ({
  status: "saved",
  bytesTotal,
  savedAt: 1,
});

describe("savedBytes", () => {
  it("sums the stored bytes of the given sets that are saved", () => {
    const offlineSets: Record<string, OfflineSetState> = {
      a: saved(100),
      b: saved(250),
      c: { status: "downloading", bytesDownloaded: 5, bytesTotal: 900, startedAt: 1 },
      d: { status: "evicted", lastKnownSavedAt: 1, lastKnownBytes: 700 },
      e: saved(4000),
    };
    expect(savedBytes(offlineSets, ["a", "b", "c", "d", "missing"])).toBe(350);
  });

  it("is 0 with nothing saved", () => {
    expect(savedBytes({}, ["a"])).toBe(0);
  });
});

describe("spaceLeft", () => {
  it("gives the share used and the bytes free", () => {
    expect(spaceLeft({ quota: 1000, usage: 250 })).toEqual({ usedShare: 0.25, freeBytes: 750 });
  });

  it("never reports more used than there is", () => {
    expect(spaceLeft({ quota: 1000, usage: 1500 })).toEqual({ usedShare: 1, freeBytes: 0 });
  });

  it.each([
    ["no estimate", null],
    ["no quota", { usage: 10 }],
    ["no usage", { quota: 10 }],
    ["a quota of 0", { quota: 0, usage: 0 }],
    ["a quota that is not a number", { quota: Number.NaN, usage: 1 }],
  ])("is null with %s", (_name, estimate) => {
    expect(spaceLeft(estimate)).toBeNull();
  });
});
