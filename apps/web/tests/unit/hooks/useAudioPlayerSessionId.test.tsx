import { sets } from "@form-at/data/sets";
import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudioPlayer } from "~/hooks/useAudioPlayer";
import { useStore } from "~/store";
import { registerAudioElement } from "~/store/playerSlice";

// Locks the session-id fix for the "plays" metric actually counting
// listening SEGMENTS (one row per pause/track-change/checkpoint beacon), not
// plays — see schema.sql's `session_id` comment. Every segment beacon
// within one continuous engagement with a track must carry the SAME
// sessionId so read-time COUNT(DISTINCT session_id) collapses them back
// into one play. The id is the listen's: coming back to a set within 5
// minutes of the last moment it played continues its listen, later it is a
// new one, and two pages playing the same set at once have one each.

let audio: HTMLAudioElement;

beforeEach(() => {
  audio = new Audio();
  registerAudioElement(audio);
  vi.useFakeTimers();
  localStorage.clear();
  useStore.setState({
    nowPlaying: null,
    isPlaying: false,
    hasError: false,
    playbackBlockedReason: null,
    offlineSets: {},
    positions: {},
  });
});

afterEach(() => {
  registerAudioElement(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function capturedBeacons(beaconSpy: ReturnType<typeof vi.spyOn>) {
  return Promise.all(
    beaconSpy.mock.calls.map(async ([, blob]) => JSON.parse(await (blob as Blob).text())),
  );
}

describe("useAudioPlayer sendPlay — session id", () => {
  it("pause/resume/pause reuses the SAME session id across both segment beacons — the exact bug this fixes", async () => {
    const track = sets[0];
    if (!track) throw new Error("catalogue empty");
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = renderHook(() => {
      const ref = useRef<HTMLAudioElement | null>(audio);
      return useAudioPlayer(ref);
    });
    act(() => useStore.setState({ nowPlaying: track }));

    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    act(() => result.current.audioProps.onPause());

    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    act(() => result.current.audioProps.onPause());

    const bodies = await capturedBeacons(beaconSpy);
    expect(bodies).toHaveLength(2);
    expect(bodies[0].sessionId).toEqual(expect.any(String));
    expect(bodies[1].sessionId).toBe(bodies[0].sessionId);
  });

  it("the pagehide beacon carries the session id set at track load, not null", async () => {
    const track = sets[0];
    if (!track) throw new Error("catalogue empty");
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = renderHook(() => {
      const ref = useRef<HTMLAudioElement | null>(audio);
      return useAudioPlayer(ref);
    });
    act(() => useStore.setState({ nowPlaying: track }));

    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));

    // No onPause — the only beacon for this engagement comes from the
    // pagehide handler, which reads the same listenIdsRef entry set when the
    // track loaded (it's a ref, not React state torn down between renders).
    act(() => window.dispatchEvent(new Event("pagehide")));

    const bodies = await capturedBeacons(beaconSpy);
    expect(bodies).toHaveLength(1);
    expect(bodies[0].sessionId).toEqual(expect.any(String));
  });

  async function backToA(awayMs: number) {
    const trackA = sets[0];
    const trackB = sets[1];
    if (!trackA || !trackB) throw new Error("catalogue needs at least two sets");
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = renderHook(() => {
      const ref = useRef<HTMLAudioElement | null>(audio);
      return useAudioPlayer(ref);
    });

    act(() => useStore.setState({ nowPlaying: trackA }));
    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));

    // Switch to B: the track-load effect's cleanup flushes A's open segment.
    await act(async () => useStore.setState({ nowPlaying: trackB }));
    await act(async () => vi.advanceTimersByTime(awayMs));

    await act(async () => useStore.setState({ nowPlaying: trackA }));
    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    act(() => result.current.audioProps.onPause());

    const bodies = (await capturedBeacons(beaconSpy)).filter((b) => b.setId === trackA.id);
    expect(bodies).toHaveLength(2);
    expect(bodies[0].sessionId).toEqual(expect.any(String));
    return bodies as { sessionId: string }[];
  }

  it("track change and back (A → B → A) within 5 minutes continues A's listen", async () => {
    const bodies = await backToA(4 * 60_000);
    expect(bodies[1]?.sessionId).toBe(bodies[0]?.sessionId);
  });

  it("track change and back after over 5 minutes is a new listen of A", async () => {
    const bodies = await backToA(6 * 60_000);
    expect(bodies[1]?.sessionId).toEqual(expect.any(String));
    expect(bodies[1]?.sessionId).not.toBe(bodies[0]?.sessionId);
  });

  // Two hook instances stand for two pages: each has its own tracker, and
  // they share this device's storage.
  async function twoPages(firstPausesBeforeSecond: boolean) {
    const track = sets[0];
    if (!track) throw new Error("catalogue empty");
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);

    const audioTabTwo = new Audio();
    const hookOne = renderHook(() => {
      const ref = useRef<HTMLAudioElement | null>(audio);
      return useAudioPlayer(ref);
    });
    act(() => useStore.setState({ nowPlaying: track }));
    act(() => hookOne.result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    if (firstPausesBeforeSecond) act(() => hookOne.result.current.audioProps.onPause());

    registerAudioElement(audioTabTwo);
    const hookTwo = renderHook(() => {
      const ref = useRef<HTMLAudioElement | null>(audioTabTwo);
      return useAudioPlayer(ref);
    });
    // Unloading the set also flushes the first page's segment, if still open.
    act(() => useStore.setState({ nowPlaying: null }));
    act(() => useStore.setState({ nowPlaying: track }));
    act(() => hookTwo.result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    act(() => hookTwo.result.current.audioProps.onPause());

    const bodies = await capturedBeacons(beaconSpy);
    expect(bodies).toHaveLength(2);
    return bodies as { sessionId: string }[];
  }

  it("two pages playing the same set at once get different session ids", async () => {
    const bodies = await twoPages(false);
    expect(bodies[0]?.sessionId).not.toBe(bodies[1]?.sessionId);
  });

  it("a second page that plays the set after the first paused continues its listen", async () => {
    const bodies = await twoPages(true);
    expect(bodies[1]?.sessionId).toBe(bodies[0]?.sessionId);
  });
});
