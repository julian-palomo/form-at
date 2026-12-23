import { sets } from "@form-at/data/sets";
import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudioPlayer } from "~/hooks/useAudioPlayer";
import { useStore } from "~/store";
import { registerAudioElement } from "~/store/playerSlice";

// A phone gives no event when an app playing in the background is swiped away
// or killed, so the time listened has to be sent before that: when the page
// becomes hidden, and every two minutes while the set plays.

const track = sets[0];
if (!track) throw new Error("catalogue empty");

let audio: HTMLAudioElement;
let visibility: DocumentVisibilityState;

beforeEach(() => {
  audio = new Audio();
  registerAudioElement(audio);
  vi.useFakeTimers();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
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

async function startPlaying() {
  const beacon = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
  const { result } = renderHook(() => {
    const ref = useRef<HTMLAudioElement | null>(audio);
    return useAudioPlayer(ref);
  });
  await act(async () => useStore.getState().playTrack(track as (typeof sets)[number]));
  act(() => result.current.audioProps.onPlay());
  const bodies = () =>
    Promise.all(beacon.mock.calls.map(async ([, b]) => JSON.parse(await (b as Blob).text())));
  const pause = () => {
    audio.pause();
    act(() => result.current.audioProps.onPause());
  };
  return { bodies, pause };
}

const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));

function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

function timeUpdateAt(seconds: number) {
  Object.defineProperty(audio, "currentTime", {
    configurable: true,
    writable: true,
    value: seconds,
  });
  act(() => {
    audio.dispatchEvent(new Event("timeupdate"));
  });
}

const secondsOf = (bodies: { listenedSeconds: number }[]) => bodies.map((b) => b.listenedSeconds);

describe("useAudioPlayer checkpoints", () => {
  it("sends the time so far when the page becomes hidden, and the rest as the same listen", async () => {
    const { bodies, pause } = await startPlaying();

    await wait(10_600);
    setVisibility("hidden");
    expect(secondsOf(await bodies())).toEqual([10]);

    // 10.6s and 9.4s: 20 whole seconds only if the 0.6s is carried over.
    await wait(9_400);
    pause();

    const sent = await bodies();
    expect(secondsOf(sent)).toEqual([10, 10]);
    expect(sent[0].sessionId).toBeTruthy();
    expect(sent[1].sessionId).toBe(sent[0].sessionId);
  });

  it("sends the time every two minutes while the set plays, with no other event", async () => {
    const { bodies } = await startPlaying();
    setVisibility("hidden");

    for (let second = 1; second <= 300; second++) {
      await wait(1000);
      timeUpdateAt(second);
    }

    const sent = await bodies();
    expect(secondsOf(sent)).toEqual([120, 120]);
    expect(sent.map((b) => b.endPosition)).toEqual([120, 240]);
  });

  it("sends nothing when the page becomes visible again", async () => {
    const { bodies } = await startPlaying();
    await wait(10_000);
    setVisibility("visible");
    expect(await bodies()).toEqual([]);
  });

  it("sends nothing more when a paused set's page becomes hidden", async () => {
    const { bodies, pause } = await startPlaying();
    await wait(10_000);
    pause();
    await wait(60_000);
    setVisibility("hidden");
    expect(secondsOf(await bodies())).toEqual([10]);
  });

  it("carries on a stretch under 3 seconds instead of dropping it", async () => {
    const { bodies, pause } = await startPlaying();
    await wait(2000);
    setVisibility("hidden");
    expect(await bodies()).toEqual([]);
    await wait(2000);
    pause();
    expect(secondsOf(await bodies())).toEqual([4]);
  });

  it("sends the time on pagehide, and only once when the page was hidden just before", async () => {
    const { bodies } = await startPlaying();
    await wait(10_000);
    act(() => window.dispatchEvent(new Event("pagehide")));
    expect(secondsOf(await bodies())).toEqual([10]);

    await wait(5000);
    timeUpdateAt(15);
    setVisibility("hidden");
    act(() => window.dispatchEvent(new Event("pagehide")));
    expect(secondsOf(await bodies())).toEqual([10, 5]);
  });

  it("doesn't count a stalled set again each time the page is hidden", async () => {
    const { bodies, pause } = await startPlaying();
    await wait(10_000);
    timeUpdateAt(10);
    setVisibility("hidden");
    await wait(60_000);
    setVisibility("hidden");
    await wait(60_000);
    setVisibility("hidden");
    expect(secondsOf(await bodies())).toEqual([10]);

    // The connection returns and the set moves on from where it stopped.
    await wait(5000);
    timeUpdateAt(15);
    pause();
    expect(secondsOf(await bodies())).toEqual([10, 5]);
  });

  it("saves the resume position when the page becomes hidden", async () => {
    await startPlaying();
    await wait(10_000);
    timeUpdateAt(754.9);
    setVisibility("hidden");
    expect(useStore.getState().positions[track.id]).toBe(754);
  });
});
