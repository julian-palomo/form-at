import type { Page } from "@playwright/test";

// Headless browsers in CI can fire clicks before React attaches event handlers
// to interactive elements. The root layout sets `body[data-hydrated="true"]`
// once its mount effect runs — wait for that before any click.
export async function gotoAndHydrate(page: Page, url: string) {
  await page.goto(url);
  await page.locator("body[data-hydrated='true']").waitFor({ timeout: 10_000 });
}

// One silent MP3 frame: <audio> needs real bytes to reach "playing".
const SILENT_MP3_BASE64 =
  "SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//tQwAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAACAAACgAB4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eAAAAAA";

// Answers every set's audio with the silent frame, so a press on ▶ plays
// without reaching R2.
export async function mockAudio(page: Page) {
  await page.route(/\.mp3(\?.*)?$/i, (route) =>
    route.fulfill({
      status: 200,
      contentType: "audio/mpeg",
      body: Buffer.from(SILENT_MP3_BASE64, "base64"),
    }),
  );
}

// Silence as a WAV of the length asked for: long enough to pass the beacon's
// three-second minimum, which the sub-second MP3 above can't.
export function silentWav(seconds: number): Buffer {
  const sampleRate = 8000;
  const dataBytes = sampleRate * seconds;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataBytes, 40);
  return Buffer.concat([header, Buffer.alloc(dataBytes, 128)]);
}
