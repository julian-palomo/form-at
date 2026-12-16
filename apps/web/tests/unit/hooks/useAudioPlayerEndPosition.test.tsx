import { sets } from "@form-at/data/sets";
import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudioPlayer } from "~/hooks/useAudioPlayer";
import { useStore } from "~/store";
import { registerAudioElement } from "~/store/playerSlice";

// Every play beacon says how far into the set the listener was when that
// stretch of listening ended. The position comes from the audio element's
// own `timeupdate`s, kept per set, because by the time a beacon for the
// previous set is sent the element may already belong to the next one.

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

/** The element reports a position, as it does about four times a second while playing. */
function timeUpdateAt(seconds: number) {
  Object.defineProperty(audio, "currentTime", { configurable: true, value: seconds });
  act(() => {
    audio.dispatchEvent(new Event("timeupdate"));
  });
}

function mountPlayer() {
  return renderHook(() => {
    const ref = useRef<HTMLAudioElement | null>(audio);
    return useAudioPlayer(ref);
  });
}

describe("useAudioPlayer sendPlay — end position", () => {
  it("the pause beacon carries the last position the element reported, in whole seconds", async () => {
    const track = sets[0];
    if (!track) throw new Error("catalogue empty");
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();
    act(() => useStore.setState({ nowPlaying: track }));

    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    timeUpdateAt(120.2);
    timeUpdateAt(754.9);
    act(() => result.current.audioProps.onPause());

    const bodies = await capturedBeacons(beaconSpy);
    expect(bodies).toHaveLength(1);
    expect(bodies[0].endPosition).toBe(754);
  });

  it("is null when the element never reported a position for that set", async () => {
    const track = sets[0];
    if (!track) throw new Error("catalogue empty");
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();
    act(() => useStore.setState({ nowPlaying: track }));

    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    act(() => result.current.audioProps.onPause());

    const bodies = await capturedBeacons(beaconSpy);
    expect(bodies).toHaveLength(1);
    expect(bodies[0].endPosition).toBeNull();
  });

  // A tap on another set: the store's `playTrack` stamps the element with the
  // new set and its position drops to 0, and only then is the previous set's
  // beacon sent.
  it("after a switch, the previous set's beacon carries that set's position, not the new set's 0", async () => {
    const trackA = sets[0];
    const trackB = sets[1];
    if (!trackA || !trackB) throw new Error("catalogue needs at least two sets");
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();
    act(() => useStore.setState({ nowPlaying: trackA }));

    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    timeUpdateAt(1800);

    audio.dataset.trackId = trackB.id;
    timeUpdateAt(0);
    await act(async () => useStore.setState({ nowPlaying: trackB }));

    const bodies = (await capturedBeacons(beaconSpy)).filter((b) => b.setId === trackA.id);
    expect(bodies).toHaveLength(1);
    expect(bodies[0].endPosition).toBe(1800);
  });

  it("coming back to a set doesn't report the position it was left at last time", async () => {
    const trackA = sets[0];
    const trackB = sets[1];
    if (!trackA || !trackB) throw new Error("catalogue needs at least two sets");
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();
    act(() => useStore.setState({ nowPlaying: trackA }));
    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    timeUpdateAt(1800);
    await act(async () => useStore.setState({ nowPlaying: trackB }));

    // Back on the first set, which stalls: no position is reported this time.
    await act(async () => useStore.setState({ nowPlaying: trackA }));
    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    act(() => result.current.audioProps.onPause());

    const bodies = (await capturedBeacons(beaconSpy)).filter((b) => b.setId === trackA.id);
    expect(bodies).toHaveLength(2);
    expect(bodies[0].endPosition).toBe(1800);
    expect(bodies[1].endPosition).toBeNull();
  });

  it("the beacon sent when the page closes carries the position too", async () => {
    const track = sets[0];
    if (!track) throw new Error("catalogue empty");
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = mountPlayer();
    act(() => useStore.setState({ nowPlaying: track }));

    act(() => result.current.audioProps.onPlay());
    await act(async () => vi.advanceTimersByTime(3500));
    timeUpdateAt(42);
    act(() => window.dispatchEvent(new Event("beforeunload")));

    const bodies = await capturedBeacons(beaconSpy);
    expect(bodies[0].endPosition).toBe(42);
  });
});
