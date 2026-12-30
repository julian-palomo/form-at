import type { ListenReport } from "@form-at/data/intake";
import { sets } from "@form-at/data/sets";
import { act, renderHook } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { putReport } from "~/data/outbox";
import { useAudioPlayer } from "~/hooks/useAudioPlayer";
import { useStore } from "~/store";
import { registerAudioElement } from "~/store/playerSlice";

// The hook feeds two ways of counting a listen: the segments sent to
// /api/signal and the reports kept in the outbox. Both must name the listen
// with the same id.

vi.mock("~/data/outbox", () => ({
  putReport: vi.fn(async () => {}),
  sendOutbox: vi.fn(async () => {}),
  noteFailedTry: vi.fn(async () => {}),
}));

const trackA = sets[0];
const trackB = sets[1];
if (!trackA || !trackB) throw new Error("catalogue needs at least two sets");

let audio: HTMLAudioElement;
let position: number;

beforeEach(() => {
  audio = new Audio();
  position = 0;
  // jsdom's element never plays: the test says where it is.
  Object.defineProperty(audio, "currentTime", { get: () => position, configurable: true });
  registerAudioElement(audio);
  vi.useFakeTimers();
  localStorage.clear();
  vi.mocked(putReport).mockClear();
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

const render = () =>
  renderHook(() => {
    const ref = useRef<HTMLAudioElement | null>(audio);
    return useAudioPlayer(ref);
  });

/** The set plays for `seconds`, a `timeupdate` each second. */
async function play(seconds: number) {
  for (let step = 0; step < seconds; step += 1) {
    await act(async () => vi.advanceTimersByTime(1000));
    position += 1;
    act(() => void audio.dispatchEvent(new Event("timeupdate")));
  }
}

async function beacons(spy: ReturnType<typeof vi.spyOn>) {
  return Promise.all(
    spy.mock.calls.map(async ([, blob]) => JSON.parse(await (blob as Blob).text())),
  ) as Promise<{ setId: string; sessionId: string; listenedSeconds: number }[]>;
}

const reports = () => vi.mocked(putReport).mock.calls.map(([report]) => report as ListenReport);

describe("useAudioPlayer, the listen's id", () => {
  it("gives the segment and the report of a listen the same id", async () => {
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = render();
    act(() => useStore.setState({ nowPlaying: trackA }));
    act(() => result.current.audioProps.onPlay());
    await play(5);
    act(() => result.current.audioProps.onPause());

    const [segment] = await beacons(beaconSpy);
    const report = reports().pop();
    expect(segment?.sessionId).toEqual(expect.any(String));
    expect(report).toMatchObject({
      id: segment?.sessionId,
      setId: trackA.id,
      setTitle: trackA.title,
      setArtist: trackA.artist,
      listenedSeconds: 5,
      endPosition: 5,
    });
  });

  it("counts in the report what played, not a seek", async () => {
    const { result } = render();
    act(() => useStore.setState({ nowPlaying: trackA }));
    act(() => result.current.audioProps.onPlay());
    await play(4);
    position = 2000;
    act(() => void audio.dispatchEvent(new Event("seeking")));
    await play(4);
    act(() => result.current.audioProps.onPause());
    // The write to the outbox is asked for, not awaited, by the player.
    await act(async () => {});
    expect(reports().pop()).toMatchObject({ listenedSeconds: 8, endPosition: 2004 });
  });

  it("B starts playing before A is flushed, and A's segment carries A's id", async () => {
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = render();
    act(() => useStore.setState({ nowPlaying: trackA, catalogueSets: [trackA, trackB] }));
    act(() => result.current.audioProps.onPlay());
    await play(5);

    // A tap on B: the element is B's and fires `play` before React has run
    // the effect that flushes A.
    audio.dataset.trackId = trackB.id;
    position = 0;
    act(() => result.current.audioProps.onPlay());
    await act(async () => useStore.setState({ nowPlaying: trackB }));
    await play(5);
    act(() => result.current.audioProps.onPause());

    const sent = await beacons(beaconSpy);
    const ofA = sent.find((segment) => segment.setId === trackA.id);
    const ofB = sent.find((segment) => segment.setId === trackB.id);
    expect(ofA?.sessionId).toEqual(expect.any(String));
    expect(ofB?.sessionId).toEqual(expect.any(String));
    expect(ofA?.sessionId).not.toBe(ofB?.sessionId);
    const lastOf = (setId: string) =>
      reports()
        .filter((report) => report.setId === setId)
        .pop();
    expect(lastOf(trackA.id)).toMatchObject({ id: ofA?.sessionId, listenedSeconds: 5 });
    expect(lastOf(trackB.id)).toMatchObject({ id: ofB?.sessionId, listenedSeconds: 5 });
  });

  it("starts a new listen, in both ways, when the set plays again after a pause of over 5 minutes", async () => {
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = render();
    act(() => useStore.setState({ nowPlaying: trackA }));
    act(() => result.current.audioProps.onPlay());
    await play(5);
    act(() => result.current.audioProps.onPause());
    await act(async () => vi.advanceTimersByTime(6 * 60_000));
    act(() => result.current.audioProps.onPlay());
    await play(5);
    act(() => result.current.audioProps.onPause());

    const [first, second] = await beacons(beaconSpy);
    expect(second?.sessionId).not.toBe(first?.sessionId);
    expect(reports().pop()).toMatchObject({ id: second?.sessionId, listenedSeconds: 5 });
  });

  it("after a stall of over 5 minutes, sends what the segment held under the old listen, then goes on under a new one", async () => {
    const beaconSpy = vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const { result } = render();
    act(() => useStore.setState({ nowPlaying: trackA }));
    act(() => result.current.audioProps.onPlay());
    await play(5);
    // The connection drops: no pause, no timeupdate, for 6 minutes.
    await act(async () => vi.advanceTimersByTime(6 * 60_000));
    await play(5);
    act(() => result.current.audioProps.onPause());

    const sent = await beacons(beaconSpy);
    expect(sent).toHaveLength(2);
    expect(sent[1]?.sessionId).not.toBe(sent[0]?.sessionId);
    const ids = [...new Set(reports().map((report) => report.id))];
    expect(ids).toEqual([sent[0]?.sessionId, sent[1]?.sessionId]);
  });

  it("writes the report when the page is hidden, with what played up to then", async () => {
    const { result } = render();
    act(() => useStore.setState({ nowPlaying: trackA }));
    act(() => result.current.audioProps.onPlay());
    await play(4);
    await act(async () => vi.advanceTimersByTime(20_000));
    position += 20;
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await act(async () => {});
    expect(reports().pop()).toMatchObject({ listenedSeconds: 24, endPosition: 24 });
  });
});
