import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useFigures } from "~/hooks/useFigures";

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
let isOnline = true;
const connect = (online: boolean) =>
  act(async () => {
    isOnline = online;
    window.dispatchEvent(new Event(online ? "online" : "offline"));
  });
const fetchMock = vi.fn();
const answers = (body: unknown, status = 200) =>
  fetchMock.mockImplementation(async () => Response.json(body, { status }));

beforeEach(() => {
  vi.useFakeTimers();
  isOnline = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => isOnline);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Plays = { plays: number };
const isPlays = (raw: unknown): raw is Plays =>
  typeof (raw as Partial<Plays> | null)?.plays === "number";
const start = () => renderHook(() => useFigures("/api/figures?set=a", { plays: 1 }, isPlays));

it("reads on loading and every 10 seconds", async () => {
  answers({ plays: 2 });
  const { result } = start();
  expect(result.current).toEqual({ plays: 1 });
  await pass(0);
  expect(result.current).toEqual({ plays: 2 });
  expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/figures?set=a");
  answers({ plays: 3 });
  await pass(9_999);
  expect(result.current).toEqual({ plays: 2 });
  await pass(1);
  expect(result.current).toEqual({ plays: 3 });
});

it("asks for nothing offline, and once on being back online", async () => {
  answers({ plays: 2 });
  isOnline = false;
  start();
  await pass(60_000);
  expect(fetchMock).not.toHaveBeenCalled();
  await connect(true);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("reads nothing when the page loaded with no figures", async () => {
  renderHook(() => useFigures("/api/figures?set=a", null, isPlays));
  await pass(60_000);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("keeps the last figures when a read fails, has none or has another shape", async () => {
  answers({ error: "x" }, 503);
  const { result } = start();
  await pass(0);
  expect(result.current).toEqual({ plays: 1 });
  answers(null);
  await pass(10_000);
  answers({ renamed: 5 });
  await pass(10_000);
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(result.current).toEqual({ plays: 1 });
});
