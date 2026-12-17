import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for Web Audio that records the graph each sound builds: every
// node, what it connects to, and when its sources start and stop.
type FakeNode = {
  kind: string;
  connectedTo: FakeNode[];
  connect: (to: FakeNode) => FakeNode;
  startAt?: number;
  stopAt?: number;
};

function param() {
  return {
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  };
}

let contexts: FakeContext[] = [];
class FakeContext {
  nodes: FakeNode[] = [];
  currentTime = 10;
  sampleRate = 48_000;
  state = "running";
  destination: FakeNode = this.node("destination");
  createMediaElementSource = vi.fn();
  resume = vi.fn(async () => {});
  constructor() {
    contexts.push(this);
  }
  node(kind: string, extra: object = {}): FakeNode {
    const n: FakeNode = {
      kind,
      connectedTo: [],
      connect(to) {
        n.connectedTo.push(to);
        return to;
      },
      ...extra,
    };
    this.nodes.push(n);
    return n;
  }
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  createGain() {
    return this.node("gain", { gain: param() });
  }
  createBiquadFilter() {
    return this.node("filter", { type: "lowpass", frequency: param(), Q: param() });
  }
  source(kind: string, extra: object) {
    const n = this.node(kind, extra);
    return Object.assign(n, {
      start: (at: number) => {
        n.startAt = at;
      },
      stop: (at: number) => {
        n.stopAt = at;
      },
    });
  }
  createBufferSource() {
    return this.source("buffer", { buffer: null });
  }
  createOscillator() {
    return this.source("oscillator", { type: "sine", frequency: param() });
  }
}

// Every path from a node ends at the context's destination.
function reachesDestination(node: FakeNode, destination: FakeNode): boolean {
  if (node === destination) return true;
  return (
    node.connectedTo.length > 0 && node.connectedTo.every((n) => reachesDestination(n, destination))
  );
}

beforeEach(() => {
  contexts = [];
  vi.resetModules();
  vi.stubGlobal("AudioContext", FakeContext);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("uiSounds", () => {
  it.each(["tick", "key", "chime"] as const)(
    "plays %s through Web Audio alone, never through an <audio> element",
    async (sound) => {
      const play = vi.spyOn(HTMLMediaElement.prototype, "play");
      const pause = vi.spyOn(HTMLMediaElement.prototype, "pause");
      const load = vi.spyOn(HTMLMediaElement.prototype, "load");
      const { prepareSounds, playSound } = await import("~/utils/uiSounds");
      prepareSounds();
      playSound(sound);
      const [context] = contexts;
      if (!context) throw new Error("no AudioContext");
      expect(context.createMediaElementSource).not.toHaveBeenCalled();
      expect(play).not.toHaveBeenCalled();
      expect(pause).not.toHaveBeenCalled();
      expect(load).not.toHaveBeenCalled();
      const sources = context.nodes.filter((n) => n.kind === "buffer" || n.kind === "oscillator");
      expect(sources.length).toBeGreaterThan(0);
      for (const s of sources) expect(reachesDestination(s, context.destination)).toBe(true);
    },
  );

  it.each(["tick", "key", "chime"] as const)("ends %s within 150ms", async (sound) => {
    const { prepareSounds, playSound } = await import("~/utils/uiSounds");
    prepareSounds();
    playSound(sound);
    const [context] = contexts;
    if (!context) throw new Error("no AudioContext");
    const sources = context.nodes.filter((n) => n.startAt !== undefined);
    const start = Math.min(...sources.map((n) => n.startAt ?? 0));
    const end = Math.max(...sources.map((n) => n.stopAt ?? Number.POSITIVE_INFINITY));
    expect(end - start).toBeLessThanOrEqual(0.15);
  });

  it("creates one context, and plays nothing before it exists", async () => {
    const { prepareSounds, playSound, hasSoundContext } = await import("~/utils/uiSounds");
    playSound("tick");
    expect(contexts).toHaveLength(0);
    expect(hasSoundContext()).toBe(false);
    prepareSounds();
    prepareSounds();
    expect(contexts).toHaveLength(1);
  });

  it("resumes a suspended context when a press prepares it", async () => {
    const { prepareSounds } = await import("~/utils/uiSounds");
    prepareSounds();
    const [context] = contexts;
    if (!context) throw new Error("no AudioContext");
    context.state = "suspended";
    prepareSounds();
    expect(context.resume).toHaveBeenCalled();
  });

  it.each(["tick", "key"] as const)(
    "varies %s's pitch by about 3% each time, never the chime's",
    async (sound) => {
      const { prepareSounds, playSound } = await import("~/utils/uiSounds");
      prepareSounds();
      const random = vi.spyOn(Math, "random");
      const frequencies = (n: number) =>
        (contexts[0]?.nodes ?? []).slice(n).flatMap((node) => {
          const f = (node as unknown as { frequency?: { value: number } }).frequency;
          return f ? [f.value] : [];
        });
      const before = contexts[0]?.nodes.length ?? 0;
      random.mockReturnValue(0);
      playSound(sound);
      const mid = contexts[0]?.nodes.length ?? 0;
      random.mockReturnValue(1);
      playSound(sound);
      const low = frequencies(before).slice(
        0,
        frequencies(before).length - frequencies(mid).length,
      );
      const high = frequencies(mid);
      expect(low.length).toBeGreaterThan(0);
      low.forEach((f, i) => {
        const other = high[i] ?? 0;
        expect(other).not.toBe(f);
        expect(other / f).toBeLessThanOrEqual(1.07);
        expect(other / f).toBeGreaterThanOrEqual(1.05);
      });
    },
  );
});
