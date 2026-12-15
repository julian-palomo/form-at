// Reads an MP3's first frame: the MPEG-1 Layer III header, the ID3v2 tag
// ahead of it, and LAME's bitrate tag. The Story video's excerpt fetch
// (apps/web) uses it to seek by byte offset, and the admin upload form uses it
// to warn about a file that isn't constant bitrate.
//
// MPEG-1 Layer III only (every catalogue set is 320kbps / 48kHz CBR with a
// LAME `Info` tag).

const MPEG1_L3_KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG1_SAMPLE_RATES = [44100, 48000, 32000, 0];
const SAMPLES_PER_FRAME = 1152;

/** Bytes to read after the ID3 tag to hold a whole first frame: the largest
 *  MPEG-1 Layer III frame is 1441 bytes (320kbps at 32kHz). */
export const FIRST_FRAME_PROBE_BYTES = 2048;

export interface FrameHeader {
  bitrateKbps: number;
  sampleRate: number;
  /** Bytes in this frame, padding byte included. */
  frameBytes: number;
}

/** Parses an MPEG-1 Layer III frame header at `at`, or null if there isn't one. */
export function parseFrameHeader(bytes: Uint8Array, at: number): FrameHeader | null {
  const b0 = bytes[at];
  const b1 = bytes[at + 1];
  const b2 = bytes[at + 2];
  if (b0 === undefined || b1 === undefined || b2 === undefined) return null;
  if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const version = (b1 >> 3) & 3;
  const layer = (b1 >> 1) & 3;
  if (version !== 3 || layer !== 1) return null;
  const bitrateKbps = MPEG1_L3_KBPS[b2 >> 4] ?? 0;
  const sampleRate = MPEG1_SAMPLE_RATES[(b2 >> 2) & 3] ?? 0;
  if (!bitrateKbps || !sampleRate) return null;
  const padding = (b2 >> 1) & 1;
  return {
    bitrateKbps,
    sampleRate,
    frameBytes: Math.floor((144 * bitrateKbps * 1000) / sampleRate) + padding,
  };
}

/**
 * Where the audio starts after an ID3v2 tag at the head of the file, from its
 * first 10 bytes; 0 when there's no tag. The size is syncsafe (7 bits per
 * byte), and a footer, when flagged, adds another 10 bytes.
 */
export function id3TagEnd(head: Uint8Array): number {
  if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return 0;
  const byte = (i: number) => (head[i] ?? 0) & 0x7f;
  const size = (byte(6) << 21) | (byte(7) << 14) | (byte(8) << 7) | byte(9);
  const hasFooter = ((head[5] ?? 0) & 0x10) !== 0;
  return 10 + size + (hasFooter ? 10 : 0);
}

/**
 * - `cbr`: LAME's `Info` tag in the first frame — constant bitrate.
 * - `vbr`: a `Xing` or `VBRI` tag — variable bitrate.
 * - `unknown`: no tag. Possibly CBR from another encoder, but nothing proves
 *   it, so callers treat it like VBR.
 */
export type Mp3Encoding = "cbr" | "vbr" | "unknown";

export function detectEncoding(firstFrame: Uint8Array): Mp3Encoding {
  let text = "";
  for (const byte of firstFrame) text += String.fromCharCode(byte);
  if (text.includes("Xing") || text.includes("VBRI")) return "vbr";
  if (text.includes("Info")) return "cbr";
  return "unknown";
}

export interface Mp3Layout {
  /** Byte offset of the first audio frame: after the ID3 tag and the tag frame. */
  audioStart: number;
  sampleRate: number;
  bitrateKbps: number;
  /** Mean frame length. Fractional when padding alternates (e.g. 44.1kHz). */
  bytesPerFrame: number;
  frameSeconds: number;
}

/**
 * The file's frame layout, from where its ID3 tag ends and the bytes that
 * follow (at least one whole frame). Null if those bytes don't start with an
 * MPEG-1 Layer III frame.
 */
export function readMp3Layout(
  id3End: number,
  firstFrame: Uint8Array,
): { layout: Mp3Layout; encoding: Mp3Encoding } | null {
  const header = parseFrameHeader(firstFrame, 0);
  if (!header) return null;
  const encoding = detectEncoding(firstFrame.subarray(0, header.frameBytes));
  // The Info/Xing tag lives in a frame of its own, silent, ahead of the audio.
  const audioStart = encoding === "unknown" ? id3End : id3End + header.frameBytes;
  return {
    encoding,
    layout: {
      audioStart,
      sampleRate: header.sampleRate,
      bitrateKbps: header.bitrateKbps,
      bytesPerFrame: (144 * header.bitrateKbps * 1000) / header.sampleRate,
      frameSeconds: SAMPLES_PER_FRAME / header.sampleRate,
    },
  };
}
