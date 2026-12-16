import { sets } from "@form-at/data/sets";
import { type Page, expect, test } from "@playwright/test";
import { gotoAndHydrate } from "./_helpers";

// A real page load, with the real router: the tag has to be read before the
// router tidies the address and before the set page drops `ref=story`.

const set = sets[0];
if (!set) throw new Error("the snapshot needs a set");

type Sent = { url: string; body: Record<string, unknown> };

// Keeps what each beacon carried: its body is a Blob, which the page can read
// and the network log doesn't show.
async function recordBeacons(page: Page) {
  await page.addInitScript(() => {
    const sent: Promise<{ url: string; body: unknown }>[] = [];
    (window as unknown as { beacons: () => Promise<unknown[]> }).beacons = () => Promise.all(sent);
    const original = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url, data) => {
      if (data instanceof Blob) {
        sent.push(data.text().then((text) => ({ url: String(url), body: JSON.parse(text) })));
      }
      return original(url, data);
    };
  });
}

function beacons(page: Page): Promise<Sent[]> {
  return page.evaluate(() =>
    (window as unknown as { beacons: () => Promise<unknown[]> }).beacons(),
  ) as Promise<Sent[]>;
}

const visitSources = async (page: Page) =>
  (await beacons(page)).filter((b) => b.url === "/api/visit-source").map((b) => b.body);

test.describe("visit source", () => {
  test.beforeEach(({ browserName, isMobile }) => {
    test.skip(browserName !== "chromium" || isMobile, "one browser is enough for the order");
  });

  test("a tagged link is recorded once, and moving inside the site adds nothing", async ({
    page,
  }) => {
    await recordBeacons(page);
    await gotoAndHydrate(page, `/sets/${set.id}?ref=instagram`);

    await expect
      .poll(() => visitSources(page))
      .toEqual([{ ref: "instagram", referrerHost: null, landing: `sets/${set.id}` }]);

    await page.getByRole("link", { name: /sets_archive/i }).click();
    await expect(page).toHaveURL(/\/sets$/);
    expect(await visitSources(page)).toHaveLength(1);
  });

  test("a story sticker's link counts as a visit source and still as a story link open", async ({
    page,
  }) => {
    await recordBeacons(page);
    await gotoAndHydrate(page, `/sets/${set.id}?t=10&ref=story`);

    await expect
      .poll(() => visitSources(page))
      .toEqual([{ ref: "story", referrerHost: null, landing: `sets/${set.id}` }]);
    await expect
      .poll(async () =>
        (await beacons(page)).filter((b) => b.body.event_type === "story_link_open"),
      )
      .toHaveLength(1);
    await expect(page).not.toHaveURL(/ref=/);
  });

  test("a direct arrival records one row with no tag and no host", async ({ page }) => {
    await recordBeacons(page);
    await gotoAndHydrate(page, "/");

    await expect
      .poll(() => visitSources(page))
      .toEqual([{ ref: null, referrerHost: null, landing: "home" }]);
  });
});
