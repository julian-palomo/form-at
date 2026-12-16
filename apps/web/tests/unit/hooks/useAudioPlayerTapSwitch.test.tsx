import { sets } from "@form-at/data/sets";
import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudioPlayer } from "~/hooks/useAudioPlayer";
import { useStore } from "~/store";
import { registerAudioElement } from "~/store/playerSlice";

// A set started by a tap goes through the store's `playTrack`, which gives
// the element its source and stamps it before the hook's effect runs. These
// cases drive that path, the one a listener actually uses, and hold that a
// tapped set is a play of its own: its own beacon when it is left for another
// set, its own listening time, its own session id.

let audio: HTMLAudioElement;

beforeEach(() => {
  audio = new Audio();
  registerAudioElement(audio);
  vi.useFakeTimers();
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

function mountPlayer() {
  return renderHook(() => {
    const ref = useRef<HTMLAudioElement | null>(audio);
    return useAudioPlayer(ref);
  });
}

/** Tap a set and let it play for a while, as the element's `play` event would report. */
async function tapAndListen(
  result: ReturnType<typeof mountPlayer>["result"],
  track: (typeof sets)[number],
  ms: number,
) {
  await act(async () => useStore.getState().playTrack(track));
  act(() => result.current.audioProps.onPlay());
  await act(async () => vi.advanceTimersByTime(ms));
}

describe("useAudioPlayer sendPlay — a set started by a tap", () => {
  const trackA = sets[0];
  const trackB = sets[1];
  if (!trackA || !trackB) throw new Error("catalogue needs at least two sets");

  it("sends the first set's beacon when another set is tapped", async () => {
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();

    await tapAndListen(result, trackA, 3500);
    await act(async () => useStore.getState().playTrack(trackB));

    const bodies = await capturedBeacons(beaconSpy);
    expect(bodies.map((b) => b.setId)).toEqual([trackA.id]);
    expect(bodies[0].listenedSeconds).toBe(3);
  });

  it("doesn't count the first set's listening time as the second set's", async () => {
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();

    await tapAndListen(result, trackA, 5500);
    await tapAndListen(result, trackB, 4500);
    act(() => result.current.audioProps.onPause());

    const second = (await capturedBeacons(beaconSpy)).find((b) => b.setId === trackB.id);
    expect(second?.listenedSeconds).toBe(4);
  });

  // The element is already playing the second set when the first one's
  // segment is closed, and its `play` event can come before or after that.
  it("starts counting the second set when the first one's segment closes", async () => {
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();

    await tapAndListen(result, trackA, 5500);
    await act(async () => useStore.getState().playTrack(trackB));
    expect(audio.paused).toBe(false);
    await act(async () => vi.advanceTimersByTime(4500));
    act(() => result.current.audioProps.onPause());

    const second = (await capturedBeacons(beaconSpy)).find((b) => b.setId === trackB.id);
    expect(second?.listenedSeconds).toBe(4);
  });

  // A set loaded without a tap replaces the source itself, which stops the
  // element with no `pause` event. Time spent stopped isn't listening.
  it("doesn't count idle time after a load that didn't start playing", async () => {
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();

    await tapAndListen(result, trackA, 5500);
    vi.spyOn(audio, "play").mockRejectedValue(new Error("no gesture"));
    await act(async () => useStore.getState().loadTrack(trackB));
    await act(async () => vi.advanceTimersByTime(60_000));
    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(4500));
    act(() => result.current.audioProps.onPause());

    const second = (await capturedBeacons(beaconSpy)).find((b) => b.setId === trackB.id);
    expect(second?.listenedSeconds).toBe(4);
  });

  it("gives each tapped set its own session id", async () => {
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();

    await tapAndListen(result, trackA, 3500);
    await tapAndListen(result, trackB, 3500);
    act(() => result.current.audioProps.onPause());

    const bodies = await capturedBeacons(beaconSpy);
    expect(bodies).toHaveLength(2);
    expect(bodies[0].sessionId).toEqual(expect.any(String));
    expect(bodies[1].sessionId).toEqual(expect.any(String));
    expect(bodies[1].sessionId).not.toBe(bodies[0].sessionId);
  });

  it("keeps one session id across a pause and resume of the same tapped set", async () => {
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();

    await tapAndListen(result, trackA, 3500);
    act(() => result.current.audioProps.onPause());
    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    act(() => result.current.audioProps.onPause());

    const bodies = await capturedBeacons(beaconSpy);
    expect(bodies).toHaveLength(2);
    expect(bodies[1].sessionId).toBe(bodies[0].sessionId);
    expect(bodies[0].sessionId).toEqual(expect.any(String));
  });
});
