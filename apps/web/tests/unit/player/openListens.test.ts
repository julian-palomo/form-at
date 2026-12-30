import { describe, expect, it } from "vitest";
import { createListenStore, listenFor } from "~/player/openListens";

const MINUTE = 60_000;
const T0 = 1_700_000_000_000;

function fakeStorage(): Storage {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  } as unknown as Storage;
}

describe("listenFor", () => {
  it("starts a new listen for a set never played", () => {
    const store = createListenStore(fakeStorage());
    const listen = listenFor(store, "set-a", T0, "tab-1");
    expect(listen).toMatchObject({ tab: "tab-1", startedAt: T0, listenedSeconds: 0, seq: 0 });
    expect(listen.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("continues the stored listen within 5 minutes, and starts another from then on", () => {
    const store = createListenStore(fakeStorage());
    const first = listenFor(store, "set-a", T0, "tab-1");
    store.write("set-a", { ...first, listenedSeconds: 40, seq: 3, lastListenedAt: T0 + MINUTE });
    expect(listenFor(store, "set-a", T0 + 5 * MINUTE, "tab-1")).toMatchObject({
      id: first.id,
      listenedSeconds: 40,
      seq: 3,
      startedAt: T0,
    });
    const later = listenFor(store, "set-a", T0 + 6 * MINUTE, "tab-1");
    expect(later.id).not.toBe(first.id);
    expect(later).toMatchObject({ listenedSeconds: 0, seq: 0, startedAt: T0 + 6 * MINUTE });
  });

  it("continues it after the app was closed: another page over the same storage", () => {
    const storage = fakeStorage();
    const before = createListenStore(storage);
    const first = listenFor(before, "set-a", T0, "tab-1");
    before.write("set-a", { ...first, listenedSeconds: 90, lastListenedAt: T0 + 2 * MINUTE });
    const after = createListenStore(storage);
    expect(listenFor(after, "set-a", T0 + 6 * MINUTE, "tab-2").id).toBe(first.id);
    expect(listenFor(after, "set-a", T0 + 8 * MINUTE, "tab-2").id).not.toBe(first.id);
  });

  it("keeps each set's listen apart", () => {
    const store = createListenStore(fakeStorage());
    const a = listenFor(store, "set-a", T0, "tab-1");
    store.write("set-a", a);
    expect(listenFor(store, "set-b", T0, "tab-1").id).not.toBe(a.id);
    expect(listenFor(store, "set-a", T0 + MINUTE, "tab-1").id).toBe(a.id);
  });

  it("leaves a listen another page is playing right now, and takes it once that page stopped", () => {
    const store = createListenStore(fakeStorage());
    const first = listenFor(store, "set-a", T0, "tab-1");
    store.write("set-a", {
      ...first,
      playing: true,
      lastListenedAt: T0 + 10_000,
      heldAt: T0 + 10_000,
    });
    expect(listenFor(store, "set-a", T0 + 12_000, "tab-2").id).not.toBe(first.id);
    expect(listenFor(store, "set-a", T0 + 12_000, "tab-1").id).toBe(first.id);
    // Still marked as playing, but not written for over 15 seconds: that page is gone.
    expect(listenFor(store, "set-a", T0 + 30_000, "tab-2").id).toBe(first.id);
    store.write("set-a", { ...first, playing: false, lastListenedAt: T0 + 10_000 });
    expect(listenFor(store, "set-a", T0 + 12_000, "tab-2").id).toBe(first.id);
  });

  it("drops the listens idle for over 5 minutes when it writes", () => {
    const storage = fakeStorage();
    const store = createListenStore(storage);
    store.write("set-a", listenFor(store, "set-a", T0, "tab-1"));
    store.write("set-b", listenFor(store, "set-b", T0 + 10 * MINUTE, "tab-1"));
    expect(Object.keys(JSON.parse(storage.getItem("open-listens-v1") ?? "{}"))).toEqual(["set-b"]);
  });

  it("works from memory with no storage, and with storage that throws or holds rubbish", () => {
    const none = createListenStore(null);
    const first = listenFor(none, "set-a", T0, "tab-1");
    none.write("set-a", first);
    expect(listenFor(none, "set-a", T0 + MINUTE, "tab-1").id).toBe(first.id);

    const throwing = createListenStore({
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("full");
      },
    } as unknown as Storage);
    const second = listenFor(throwing, "set-a", T0, "tab-1");
    throwing.write("set-a", second);
    expect(listenFor(throwing, "set-a", T0 + MINUTE, "tab-1").id).toBe(second.id);

    const storage = fakeStorage();
    storage.setItem("open-listens-v1", "{not json");
    expect(listenFor(createListenStore(storage), "set-a", T0, "tab-1").seq).toBe(0);
    storage.setItem("open-listens-v1", JSON.stringify({ "set-a": { id: 5 } }));
    expect(listenFor(createListenStore(storage), "set-a", T0, "tab-1").seq).toBe(0);
  });
});
