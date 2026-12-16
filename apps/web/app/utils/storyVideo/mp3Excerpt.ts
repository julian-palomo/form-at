// Fetches just the bytes of one passage of a set's MP3, for the Story video,
// so a short clip of a 100–220MB set costs well under 1MB rather than the whole file.
//
// The passage is located by byte offset, which is exact (to one 24ms frame)
// only for constant-bitrate files: every frame has the same length, so
// frame n starts at audioStart + n × bytesPerFrame. A VBR file breaks that
// arithmetic with an error that grows the deeper into the set you go, so
// anything not positively marked CBR is refused, never approximated —
// the picker promises "starts exactly here".
//
// MPEG-1 Layer III only (every catalogue set is 320kbps / 48kHz CBR with a
// LAME `Info` tag; the four 002 files carry no ID3 tag at all). The header
// reading itself lives in @form-at/data/mp3Header.

import {
  FIRST_FRAME_PROBE_BYTES,
  type FrameHeader,
  type Mp3Layout,
  id3TagEnd,
  parseFrameHeader,
  readMp3Layout,
} from "@form-at/data/mp3Header";

// Frames fetched ahead of the target. Layer III's bit reservoir lets a frame
// borrow bits from the frames before it, so decoding from the exact target
// frame garbles its start.
const PREROLL_FRAMES = 2;

// Slack past the computed end, and the window searched for a frame sync.
const SLACK_BYTES = 4096;

export interface ExcerptRange {
  /** Inclusive byte range to request. */
  from: number;
  to: number;
  /** Where the requested start sits in the decoded audio, in seconds (the preroll). */
  offsetSeconds: number;
}

/** The byte range holding [startSeconds, startSeconds + durationSeconds), preroll included. */
export function excerptByteRange(
  layout: Mp3Layout,
  startSeconds: number,
  durationSeconds: number,
): ExcerptRange {
  const target = Math.floor(startSeconds / layout.frameSeconds);
  const first = Math.max(0, target - PREROLL_FRAMES);
  const frames = Math.ceil(durationSeconds / layout.frameSeconds) + (target - first) + 2;
  const from = layout.audioStart + Math.floor(first * layout.bytesPerFrame);
  const to = from + Math.ceil(frames * layout.bytesPerFrame) + SLACK_BYTES;
  const offsetSeconds =
    (target - first) * layout.frameSeconds + (startSeconds - target * layout.frameSeconds);
  return { from, to, offsetSeconds };
}

/**
 * First offset in `bytes` where a frame matching `like` starts AND the next
 * frame does too. One matching header alone isn't enough: 0xFFE… byte pairs
 * occur inside audio data, and decoding from a false sync produces noise.
 */
export function findFrameSync(
  bytes: Uint8Array,
  like: Pick<FrameHeader, "sampleRate" | "bitrateKbps">,
): number {
  const limit = Math.min(bytes.length, SLACK_BYTES);
  for (let i = 0; i < limit; i++) {
    const header = parseFrameHeader(bytes, i);
    if (!header || header.sampleRate !== like.sampleRate || header.bitrateKbps !== like.bitrateKbps)
      continue;
    if (parseFrameHeader(bytes, i + header.frameBytes)) return i;
  }
  return -1;
}

export type Mp3ExcerptFailure = "not-cbr" | "not-mp3" | "no-range-support" | "http" | "no-sync";

export class Mp3ExcerptError extends Error {
  constructor(
    readonly failure: Mp3ExcerptFailure,
    message: string,
  ) {
    super(message);
    this.name = "Mp3ExcerptError";
  }
}

/** Fetches bytes [from, to] of `url`, inclusive; `signal` aborts the request. */
export type RangeFetch = (
  url: string,
  from: number,
  to: number,
  signal?: AbortSignal,
) => Promise<Uint8Array>;

/**
 * A RangeFetch over `fetch`. Anything but a 206 is an error, and its body is
 * cancelled unread: a server that ignores Range answers 200 with the entire
 * 100–220MB set, which must never be downloaded by accident.
 */
export function rangeFetcher(fetchFn: typeof fetch = fetch): RangeFetch {
  return async (url, from, to, signal) => {
    const res = await fetchFn(url, { headers: { Range: `bytes=${from}-${to}` }, signal });
    if (res.status !== 206) {
      await res.body?.cancel();
      throw res.ok
        ? new Mp3ExcerptError(
            "no-range-support",
            `expected 206 for a Range request, got ${res.status}`,
          )
        : new Mp3ExcerptError("http", `HTTP ${res.status}`);
    }
    return new Uint8Array(await res.arrayBuffer());
  };
}

/** Reads the file's layout with two small Range requests; refuses anything not CBR. */
async function fetchMp3Layout(
  url: string,
  fetchRange: RangeFetch,
  signal?: AbortSignal,
): Promise<Mp3Layout> {
  const id3End = id3TagEnd(await fetchRange(url, 0, 9, signal));
  const probe = await fetchRange(url, id3End, id3End + FIRST_FRAME_PROBE_BYTES - 1, signal);
  const read = readMp3Layout(id3End, probe);
  if (!read)
    throw new Mp3ExcerptError("not-mp3", "no MPEG-1 Layer III frame where the audio should start");
  if (read.encoding !== "cbr") {
    throw new Mp3ExcerptError(
      "not-cbr",
      `variable or unmarked bitrate (${read.encoding}): exact start times aren't possible`,
    );
  }
  return read.layout;
}

export interface Excerpt<T> {
  /** The decoded audio, preroll included. */
  audio: T;
  /** Where the requested start sits in `audio`, in seconds. */
  offsetSeconds: number;
  durationSeconds: number;
  layout: Mp3Layout;
}

/**
 * Fetches and decodes [startSeconds, startSeconds + durationSeconds) of a CBR
 * MP3. `decode` is typically `(data) => audioContext.decodeAudioData(data)`.
 * Aborting `signal` cancels whichever request is in flight and skips the
 * decode; the promise rejects with the signal's AbortError.
 */
export async function fetchExcerpt<T>(
  url: string,
  startSeconds: number,
  durationSeconds: number,
  decode: (data: ArrayBuffer) => Promise<T>,
  fetchRange: RangeFetch = rangeFetcher(),
  signal?: AbortSignal,
): Promise<Excerpt<T>> {
  const layout = await fetchMp3Layout(url, fetchRange, signal);
  const range = excerptByteRange(layout, startSeconds, durationSeconds);
  const bytes = await fetchRange(url, range.from, range.to, signal);
  // decodeAudioData can't be cancelled, so don't start one nobody wants.
  signal?.throwIfAborted();
  const sync = findFrameSync(bytes, layout);
  if (sync < 0) throw new Mp3ExcerptError("no-sync", "no frame sync in the fetched range");
  // slice() copies into a fresh ArrayBuffer: decodeAudioData detaches its input.
  const audio = await decode(bytes.slice(sync).buffer);
  return { audio, offsetSeconds: range.offsetSeconds, durationSeconds, layout };
}
