import { sets } from "@form-at/data/sets";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { create } from "zustand";
import { type CatalogueSlice, createCatalogueSlice } from "~/store/catalogueSlice";
import { type OfflineSlice, createOfflineSlice } from "~/store/offlineSlice";

// Removing every saved set at once: one delete for all their stored
// addresses, and nothing but the named sets changes state.

const deleteOfflineSetEntries = vi.fn().mockResolvedValue(undefined);
vi.mock("~/data/offline-audio", () => ({
  getAllOfflineEntries: vi.fn(),
  deleteOfflineSetEntries: (...a: unknown[]) => deleteOfflineSetEntries(...a),
  putOfflineAudioPair: vi.fn(),
}));

const [first, second, third] = sets;
if (!first || !second || !third) throw new Error("catalogue needs three sets");

function makeStore() {
  const store = create<OfflineSlice & CatalogueSlice>()((...a) => ({
    ...createOfflineSlice(...a),
    ...createCatalogueSlice(...a),
  }));
  store.setState({
    offlineSets: {
      [first.id]: { status: "saved", bytesTotal: 100, savedAt: 1 },
      [second.id]: { status: "saved", bytesTotal: 200, savedAt: 2 },
      [third.id]: { status: "downloading", bytesDownloaded: 1, bytesTotal: 300, startedAt: 3 },
    },
  });
  return store;
}

beforeEach(() => {
  deleteOfflineSetEntries.mockClear();
});

describe("removeAllSavedSets", () => {
  it("deletes every named set's audio and peaks in one call and marks them not saved", async () => {
    const store = makeStore();
    await store.getState().removeAllSavedSets([first.id, second.id]);

    const expected = [first, second].flatMap((s) => (s.peaks ? [s.src, s.peaks] : [s.src]));
    expect(deleteOfflineSetEntries).toHaveBeenCalledTimes(1);
    expect(deleteOfflineSetEntries).toHaveBeenCalledWith(expected);
    expect(store.getState().offlineSets[first.id]).toEqual({ status: "not-saved" });
    expect(store.getState().offlineSets[second.id]).toEqual({ status: "not-saved" });
  });

  it("leaves alone a set that is not saved, even when named", async () => {
    const store = makeStore();
    await store.getState().removeAllSavedSets([first.id, third.id]);

    expect(deleteOfflineSetEntries).toHaveBeenCalledWith(
      first.peaks ? [first.src, first.peaks] : [first.src],
    );
    expect(store.getState().offlineSets[third.id]?.status).toBe("downloading");
    expect(store.getState().offlineSets[second.id]?.status).toBe("saved");
  });

  it("leaves alone an id the catalogue does not know", async () => {
    const store = makeStore();
    store.setState((s) => ({
      offlineSets: { ...s.offlineSets, gone: { status: "saved", bytesTotal: 9, savedAt: 9 } },
    }));
    await store.getState().removeAllSavedSets(["gone"]);

    expect(deleteOfflineSetEntries).not.toHaveBeenCalled();
    expect(store.getState().offlineSets.gone?.status).toBe("saved");
  });
});
