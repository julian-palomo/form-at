import { sets } from "@form-at/data/sets";
import { type Page, expect, test } from "@playwright/test";
import { gotoAndHydrate } from "./_helpers";

const SILENT_MP3_BASE64 =
  "SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//tQwAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAACAAACgAB4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eAAAAAA";

test.describe("player", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\.mp3(\?.*)?$/i, (route) =>
      route.fulfill({
        status: 200,
        contentType: "audio/mpeg",
        body: Buffer.from(SILENT_MP3_BASE64, "base64"),
      }),
    );
  });

  test("audio element is mounted at the root", async ({ page }) => {
    await gotoAndHydrate(page, "/");
    await expect(page.locator("audio")).toBeAttached();
  });

  test("clicking a set card mounts player controls", async ({ page }) => {
    await gotoAndHydrate(page, "/sets");
    await page.locator("ul li").first().getByRole("button").first().click();
    const controls = page.getByRole("button", { name: /Pause|Play/i });
    await expect(controls.first()).toBeVisible({ timeout: 10_000 });
  });

  // Regression lock: tapping open_set_details from the FullPlayer overlay can
  // have its navigation UNDONE (the overlay's
  // history-marker cleanup raced TanStack's microtask-deferred pushState and
  // fired history.back()), and a double navigation must never leave the
  // page's content at opacity 0 under visible chrome. PASS = we land on the
  // detail page and the content actually reaches full opacity.
  test("full player open_set_details lands on the detail page with visible content", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "FullPlayer overlay is mobile-only");
    await gotoAndHydrate(page, "/sets");
    await page.getByRole("button", { name: "Play set", exact: true }).first().click();

    await page.locator("[aria-label='Open now playing']").tap();
    const detailsLink = page.getByRole("link", { name: /open_set_details/i });
    await expect(detailsLink).toBeVisible();
    await detailsLink.tap();

    await expect(page).toHaveURL(/\/sets\/.+/);
    await expect(page.getByRole("link", { name: /sets_archive/i })).toBeVisible();
    await expect(page.locator("main")).toHaveCSS("opacity", "1", { timeout: 5000 });
  });

  // TECH_DEBT 31: cached peaks are stamped with the URL they came from, so a
  // re-upload (new versioned URLs) makes the player fetch the new peaks
  // instead of drawing the old file's waveform forever. Desktop player only:
  // it's the one that mounts the waveform seeker for a restored track.
  test.describe("cached peaks stamped with their URL", () => {
    const set = sets.find((s) => s.peaks);
    if (!set?.peaks) throw new Error("the snapshot needs a set with peaks");
    const peaksPath = new URL(set.peaks).pathname;

    async function restoreWithCachedPeaks(page: Page, stampedUrl: string) {
      await page.addInitScript(
        ({ id, url }) => {
          localStorage.setItem(
            "format-player",
            JSON.stringify({
              state: {
                nowPlayingId: id,
                positions: {},
                peaksCache: { [id]: { url, peaks: [0.2, 0.4, 0.6] } },
                durations: {},
                offlineSets: {},
                hasRequestedPersist: false,
              },
              version: 0,
            }),
          );
        },
        { id: set?.id, url: stampedUrl },
      );
      const requested: string[] = [];
      await page.route(
        (url) => url.pathname === peaksPath,
        (route) => {
          requested.push(route.request().url());
          return route.fulfill({ contentType: "application/json", body: '{"peaks":[0.5,0.5]}' });
        },
      );
      await gotoAndHydrate(page, "/sets");
      return requested;
    }

    test("a stamp from another URL (a re-upload) is refetched", async ({ page, isMobile }) => {
      test.skip(isMobile, "the waveform seeker is the desktop player's");
      const requested = await restoreWithCachedPeaks(
        page,
        "https://cdn.formatglasgow.com/sets/old/peaks.json",
      );
      await expect.poll(() => requested.length, { timeout: 10_000 }).toBeGreaterThan(0);
    });

    // The control: without it, the test above would also pass if peaks were
    // simply always refetched.
    test("a stamp matching the set's peaks URL is used as it is", async ({ page, isMobile }) => {
      test.skip(isMobile, "the waveform seeker is the desktop player's");
      const requested = await restoreWithCachedPeaks(page, set?.peaks ?? "");
      await page.waitForTimeout(3000);
      expect(requested).toEqual([]);
    });
  });
});

// Only a real browser shows the order that matters here: on a tap on another
// set the element is given the new source, and reports position 0 for it,
// before the previous set's play beacon is sent.
test.describe("play beacon end position", () => {
  // Thirty seconds of silence as a WAV: long enough to pass the beacon's
  // three-second minimum, which the suite's sub-second MP3 can't.
  function silentWav(seconds: number): Buffer {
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

  test("switching sets reports where the first one was left, not 0", async ({
    page,
    browserName,
    isMobile,
  }) => {
    test.skip(browserName !== "chromium" || isMobile, "one browser is enough for the order");
    await page.route(/\.mp3(\?.*)?$/i, (route) =>
      route.fulfill({ status: 200, contentType: "audio/wav", body: silentWav(30) }),
    );
    // Keeps what each beacon carried: its body is a Blob, which the page can
    // read and the network log doesn't show.
    await page.addInitScript(() => {
      const sent: Promise<string>[] = [];
      (window as unknown as { beaconBodies: () => Promise<string[]> }).beaconBodies = () =>
        Promise.all(sent);
      const original = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = (url, data) => {
        if (String(url).endsWith("/api/signal") && data instanceof Blob) sent.push(data.text());
        return original(url, data);
      };
    });
    await gotoAndHydrate(page, "/sets");

    const playButtons = page.getByRole("button", { name: "Play set", exact: true });
    await playButtons.first().click();
    const audio = page.locator("audio");
    await expect
      .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime), { timeout: 15_000 })
      .toBeGreaterThan(5);
    const firstSetId = await audio.evaluate((a: HTMLAudioElement) => a.dataset.trackId);

    // The first set's button now reads "Pause set", so this is another set's.
    await playButtons.first().click();
    await expect
      .poll(() => audio.evaluate((a: HTMLAudioElement) => a.dataset.trackId))
      .not.toBe(firstSetId);

    // The previous set's beacon leaves once React has swapped the set over.
    const firstSetBeacon = () =>
      page.evaluate(async (id) => {
        const texts = await (
          window as unknown as { beaconBodies: () => Promise<string[]> }
        ).beaconBodies();
        const bodies = texts.map(
          (text) => JSON.parse(text) as { setId: string; endPosition: number | null },
        );
        return bodies.find((b) => b.setId === id) ?? null;
      }, firstSetId);
    await expect.poll(firstSetBeacon, { timeout: 10_000 }).not.toBeNull();
    const body = await firstSetBeacon();
    if (!body) throw new Error("no play beacon for the first set");

    expect(body.endPosition).toBeGreaterThanOrEqual(4);
  });
  test("a listen is reported to /api/collect with the id its segment carries", async ({
    page,
    browserName,
    isMobile,
  }) => {
    test.skip(browserName !== "chromium" || isMobile, "one browser is enough for the wiring");
    await page.route(/\.mp3(\?.*)?$/i, (route) =>
      route.fulfill({ status: 200, contentType: "audio/wav", body: silentWav(30) }),
    );
    // Answers as the server would for a stored report, and keeps what came.
    type Report = { kind: string; id: string; seq: number; setId: string; listenedSeconds: number };
    const collected: Report[] = [];
    await page.route("**/api/collect", async (route) => {
      const body = route.request().postDataJSON() as { messages: Report[] };
      collected.push(...body.messages);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          stored: body.messages.map(({ id, seq }) => ({ id, seq })),
          refused: [],
          failed: [],
          refusedWithoutId: 0,
        }),
      });
    });
    await page.addInitScript(() => {
      const sent: Promise<string>[] = [];
      (window as unknown as { beaconBodies: () => Promise<string[]> }).beaconBodies = () =>
        Promise.all(sent);
      const original = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = (url, data) => {
        if (String(url).endsWith("/api/signal") && data instanceof Blob) sent.push(data.text());
        return original(url, data);
      };
    });
    await gotoAndHydrate(page, "/sets");

    await page.getByRole("button", { name: "Play set", exact: true }).first().click();
    const audio = page.locator("audio");
    await expect
      .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime), { timeout: 15_000 })
      .toBeGreaterThan(5);
    // The first report leaves while the set is still playing.
    await expect.poll(() => collected.length, { timeout: 10_000 }).toBeGreaterThan(0);
    const setId = await audio.evaluate((a: HTMLAudioElement) => a.dataset.trackId);
    await audio.evaluate((a: HTMLAudioElement) => a.pause());

    const segment = async () => {
      const texts = await page.evaluate(() =>
        (window as unknown as { beaconBodies: () => Promise<string[]> }).beaconBodies(),
      );
      return texts.map((text) => JSON.parse(text) as { sessionId: string })[0] ?? null;
    };
    await expect.poll(segment, { timeout: 10_000 }).not.toBeNull();
    await expect
      .poll(() => collected[collected.length - 1]?.listenedSeconds ?? 0, { timeout: 10_000 })
      .toBeGreaterThanOrEqual(5);
    const last = collected[collected.length - 1];
    expect(last).toMatchObject({ kind: "listen", setId, id: (await segment())?.sessionId });
    expect(last?.listenedSeconds).toBeLessThan(30);
    // Stored, so the outbox is empty again.
    const kept = await page.evaluate(
      () =>
        new Promise<number>((resolve, reject) => {
          const open = indexedDB.open("outbox-v1");
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const count = open.result.transaction("reports").objectStore("reports").count();
            count.onsuccess = () => resolve(count.result);
            count.onerror = () => reject(count.error);
          };
        }),
    );
    expect(kept).toBe(0);
  });
});
