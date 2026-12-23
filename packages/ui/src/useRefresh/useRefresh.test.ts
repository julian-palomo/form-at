import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRefresh } from "./useRefresh";

let visibility: DocumentVisibilityState = "visible";
const show = (state: DocumentVisibilityState) =>
  act(async () => {
    visibility = state;
    document.dispatchEvent(new Event("visibilitychange"));
  });
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// A negative answer stands for one that wasn't read whole.
const merge = (previous: number | null, next: number) =>
  next < 0 ? { data: previous ?? 0, isComplete: false } : { data: next, isComplete: true };
const start = (read: () => Promise<number | null>, initial: number | null = 1) =>
  renderHook(() => useRefresh({ read, initial, everyMs: 30_000, merge }));

describe("useRefresh", () => {
  it("reads every 30 seconds while the page is visible, and not on loading", async () => {
    const read = vi.fn().mockResolvedValue(2);
    const { result } = start(read);
    await pass(29_999);
    expect(read).not.toHaveBeenCalled();
    expect(result.current.data).toBe(1);
    await pass(1);
    expect(result.current).toMatchObject({ data: 2, hasFailed: false });
    await pass(60_000);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("doesn't read while hidden, and reads once on coming back", async () => {
    const read = vi.fn().mockResolvedValue(2);
    start(read);
    await show("hidden");
    await pass(300_000);
    expect(read).not.toHaveBeenCalled();
    await show("visible");
    expect(read).toHaveBeenCalledTimes(1);
    await pass(29_999);
    expect(read).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("keeps the last answer when a read fails, and recovers", async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(-1)
      .mockResolvedValue(3);
    const { result } = start(read);
    const loadedAt = result.current.completeAt;
    for (let i = 0; i < 3; i++) {
      await pass(30_000);
      expect(result.current).toMatchObject({ data: 1, hasFailed: true, completeAt: loadedAt });
    }
    await pass(30_000);
    expect(result.current).toMatchObject({ data: 3, hasFailed: false });
    expect(result.current.completeAt).toBe((loadedAt ?? 0) + 120_000);
  });

  it("gives up on a read that doesn't answer, and asks again", async () => {
    const read = vi
      .fn()
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValue(7);
    const { result } = start(read);
    await pass(30_000);
    expect(result.current.hasFailed).toBe(false);
    await pass(30_000);
    expect(result.current.hasFailed).toBe(true);
    await pass(30_000);
    expect(result.current).toMatchObject({ data: 7, hasFailed: false });
  });

  it("doesn't ask again on coming back while a read is still open", async () => {
    const read = vi.fn().mockReturnValue(new Promise(() => {}));
    start(read);
    await pass(30_000);
    await show("hidden");
    await show("visible");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("stops when the page leaves", async () => {
    const read = vi.fn().mockResolvedValue(2);
    const { unmount } = start(read);
    unmount();
    await pass(300_000);
    await show("visible");
    expect(read).not.toHaveBeenCalled();
  });

  it("reads once on loading when asked to", async () => {
    const read = vi.fn().mockResolvedValue(2);
    const { result } = renderHook(() =>
      useRefresh({ read, initial: 1, everyMs: 30_000, merge, readsOnMount: true }),
    );
    await pass(0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(result.current.data).toBe(2);
  });

  it("doesn't read while disabled, and reads once when enabled again", async () => {
    const read = vi.fn().mockResolvedValue(2);
    const { result, rerender } = renderHook(
      ({ isEnabled }) => useRefresh({ read, initial: 1, everyMs: 30_000, merge, isEnabled }),
      { initialProps: { isEnabled: false } },
    );
    const loadedAt = result.current.answeredAt;
    await pass(300_000);
    await show("hidden");
    await show("visible");
    expect(read).not.toHaveBeenCalled();
    rerender({ isEnabled: true });
    expect(result.current.answeredAt).toBe(loadedAt);
    await pass(0);
    expect(read).toHaveBeenCalledTimes(1);
    await pass(30_000);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("starts as failed when the first answer is missing or not whole", () => {
    expect(start(vi.fn(), null).result.current).toMatchObject({
      hasFailed: true,
      completeAt: null,
    });
    expect(start(vi.fn(), -1).result.current.hasFailed).toBe(true);
  });
});
