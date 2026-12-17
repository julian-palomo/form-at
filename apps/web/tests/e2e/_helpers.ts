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
