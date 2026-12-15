import { encodeFinePeaks } from "@form-at/data/finePeaks";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readAudioDuration,
  readFinePeaksFile,
  readMp3Encoding,
  validateArtworkFile,
  validatePeaksFile,
} from "~/utils/validateUpload";

// Shape verified against a REAL
// peaks file pulled from R2 (t.i.l.'s set) — `{ peaks: number[] }`, exactly
// 1000 elements (apps/web/scripts/generate-peaks.ts's fixed `COARSE_PEAKS = 1000`), values
// NOT bounded to [0, 1] (real observed max: 1.137). These tests lock that
// real shape, not the originally-assumed `Array.isArray` guess.

function makeJsonFile(content: unknown, name = "peaks.json"): File {
  return new File([JSON.stringify(content)], name, { type: "application/json" });
}

const validPeaksArray = Array.from({ length: 1000 }, () => 0.5);

describe("validatePeaksFile", () => {
  it("accepts the real shape: { peaks: [1000 numbers] }", async () => {
    expect(await validatePeaksFile(makeJsonFile({ peaks: validPeaksArray }))).toBe(true);
  });

  it("accepts values above 1 (real files aren't bounded to [0,1])", async () => {
    const peaks = [...validPeaksArray];
    peaks[0] = 1.137;
    expect(await validatePeaksFile(makeJsonFile({ peaks }))).toBe(true);
  });

  it("rejects a value above the generous [0,2] headroom", async () => {
    const peaks = [...validPeaksArray];
    peaks[0] = 5;
    expect(await validatePeaksFile(makeJsonFile({ peaks }))).toBe(false);
  });

  it("rejects a negative value", async () => {
    const peaks = [...validPeaksArray];
    peaks[0] = -0.1;
    expect(await validatePeaksFile(makeJsonFile({ peaks }))).toBe(false);
  });

  it("rejects a length other than exactly 1000", async () => {
    expect(await validatePeaksFile(makeJsonFile({ peaks: validPeaksArray.slice(0, 999) }))).toBe(
      false,
    );
    expect(await validatePeaksFile(makeJsonFile({ peaks: [...validPeaksArray, 0.5] }))).toBe(false);
  });

  it("rejects missing the peaks key entirely", async () => {
    expect(await validatePeaksFile(makeJsonFile({ notPeaks: validPeaksArray }))).toBe(false);
  });

  it("rejects a non-array peaks value", async () => {
    expect(await validatePeaksFile(makeJsonFile({ peaks: "not an array" }))).toBe(false);
  });

  it("rejects a NaN/non-finite element", async () => {
    const peaks = [...validPeaksArray];
    peaks[500] = Number.NaN;
    expect(await validatePeaksFile(makeJsonFile({ peaks }))).toBe(false);
  });

  it("rejects invalid JSON", async () => {
    const file = new File(["not json{"], "peaks.json", { type: "application/json" });
    expect(await validatePeaksFile(file)).toBe(false);
  });

  it("rejects a bare array (no top-level object)", async () => {
    const file = new File([JSON.stringify(validPeaksArray)], "peaks.json");
    expect(await validatePeaksFile(file)).toBe(false);
  });
});

// The format itself is tested in packages/data's finePeaks.test.ts; these
// cover what the form gets back.
describe("readFinePeaksFile", () => {
  const binFile = (bytes: Uint8Array) => new File([bytes], "set.peaks-fine.bin");

  it("returns the length the file covers", async () => {
    const values = Array.from({ length: 27190 }, (_, i) => (i % 7) / 7);
    expect(await readFinePeaksFile(binFile(encodeFinePeaks(values)))).toEqual({
      ok: true,
      seconds: 2719,
    });
  });

  it("rejects a peaks.json picked by mistake, with the reason", async () => {
    const read = await readFinePeaksFile(makeJsonFile({ peaks: validPeaksArray }));
    expect(read).toEqual({ ok: false, reason: "not FPKS" });
  });

  it("rejects a truncated file", async () => {
    const read = await readFinePeaksFile(binFile(encodeFinePeaks([0.1, 0.2, 0.3]).slice(0, -1)));
    expect(read.ok).toBe(false);
  });

  it("rejects a file at another resolution", async () => {
    const read = await readFinePeaksFile(binFile(encodeFinePeaks([0.1, 0.2], 20)));
    expect(read).toEqual({ ok: false, reason: "20 values per second, expected 10" });
  });
});

describe("validateArtworkFile", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("accepts a file that decodes successfully", async () => {
    const bitmap = { close: vi.fn() };
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    const file = new File(["fake image bytes"], "artwork.jpg", { type: "image/jpeg" });

    expect(await validateArtworkFile(file)).toBe(true);
    expect(bitmap.close).toHaveBeenCalled();
  });

  it("rejects a file that fails to decode (e.g. a renamed non-image file)", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("not a valid image")));
    const file = new File(["not actually an image"], "fake.jpg", { type: "image/jpeg" });

    expect(await validateArtworkFile(file)).toBe(false);
  });
});

describe("readAudioDuration", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // jsdom doesn't decode real audio (no `canvas`/native media pipeline), so
  // `Audio()`'s `loadedmetadata`/`error` never fire naturally here — this
  // captures the instance `readAudioDuration` creates internally and fires
  // the events by hand, exercising the real resolve/reject wiring rather
  // than a re-implementation of it.
  function captureNextAudio(): { get: () => HTMLAudioElement } {
    let captured: HTMLAudioElement | undefined;
    const RealAudio = globalThis.Audio;
    vi.stubGlobal(
      "Audio",
      class extends RealAudio {
        constructor(...args: ConstructorParameters<typeof RealAudio>) {
          super(...args);
          captured = this;
        }
      },
    );
    return {
      get: () => {
        if (!captured) throw new Error("Audio() was never constructed");
        return captured;
      },
    };
  }

  it("resolves with the real duration on loadedmetadata", async () => {
    const capture = captureNextAudio();
    const file = new File(["fake mp3 bytes"], "set.mp3", { type: "audio/mpeg" });

    const promise = readAudioDuration(file);
    const audio = capture.get();
    Object.defineProperty(audio, "duration", { value: 2718, configurable: true });
    audio.dispatchEvent(new Event("loadedmetadata"));

    expect(await promise).toBe(2718);
  });

  it("rejects on an error event (an unplayable / invalid audio file)", async () => {
    const capture = captureNextAudio();
    const file = new File(["not audio"], "fake.mp3", { type: "audio/mpeg" });

    const promise = readAudioDuration(file);
    capture.get().dispatchEvent(new Event("error"));

    await expect(promise).rejects.toThrow("INVALID_AUDIO_FILE");
  });

  // jsdom has no SecurityPolicyViolationEvent constructor, so a plain Event
  // stands in — readAudioDuration only reads `violatedDirective` off
  // whatever it's given, and a real browser's CSP block dispatches this
  // event on `document` before the audio element's own `error` event fires,
  // which is exactly the sequence this simulates.
  it("rejects with a distinct reason when a CSP media-src violation precedes the error event", async () => {
    const capture = captureNextAudio();
    const file = new File(["fake mp3 bytes"], "set.mp3", { type: "audio/mpeg" });

    const promise = readAudioDuration(file);
    const violation = new Event("securitypolicyviolation");
    Object.assign(violation, { violatedDirective: "media-src 'self'" });
    document.dispatchEvent(violation);
    capture.get().dispatchEvent(new Event("error"));

    await expect(promise).rejects.toThrow("AUDIO_BLOCKED_BY_CSP");
  });
});

describe("readMp3Encoding", () => {
  // MPEG-1 Layer III, 320kbps, 48kHz: a 960-byte frame. LAME writes its
  // Info/Xing tag at byte 36 of the first frame.
  const HEADER_320_48 = [0xff, 0xfb, 0xe4, 0x64];
  const FRAME_BYTES = 960;

  function firstFrame(tag?: string): Uint8Array {
    const frame = new Uint8Array(FRAME_BYTES);
    frame.set(HEADER_320_48, 0);
    if (tag)
      frame.set(
        Array.from(tag, (c) => c.charCodeAt(0)),
        36,
      );
    return frame;
  }

  // An ID3v2 header declaring `size` bytes of tag body (syncsafe).
  function id3(size: number): Uint8Array {
    const tag = new Uint8Array(10 + size);
    tag.set([0x49, 0x44, 0x33, 4, 0, 0], 0);
    tag.set([(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f], 6);
    return tag;
  }

  const mp3 = (...parts: Uint8Array[]) => new File(parts, "set.mp3", { type: "audio/mpeg" });

  it("reads LAME's Info tag as cbr", async () => {
    expect(await readMp3Encoding(mp3(firstFrame("Info"), firstFrame()))).toBe("cbr");
  });

  it("reads a Xing or VBRI tag as vbr", async () => {
    expect(await readMp3Encoding(mp3(firstFrame("Xing"), firstFrame()))).toBe("vbr");
    expect(await readMp3Encoding(mp3(firstFrame("VBRI"), firstFrame()))).toBe("vbr");
  });

  it("reads a file with no tag as unknown", async () => {
    expect(await readMp3Encoding(mp3(firstFrame(), firstFrame()))).toBe("unknown");
  });

  it("finds the first frame after an ID3 tag", async () => {
    expect(await readMp3Encoding(mp3(id3(3000), firstFrame("Info"), firstFrame()))).toBe("cbr");
  });

  it("says not-mp3 when no frame starts where the audio should", async () => {
    const notAudio = new File(["not an mp3 at all"], "set.mp3", { type: "audio/mpeg" });
    expect(await readMp3Encoding(notAudio)).toBe("not-mp3");
  });
});
