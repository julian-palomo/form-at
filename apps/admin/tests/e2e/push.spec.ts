import { expect, test } from "@playwright/test";
import { gotoAndHydrate } from "./_helpers";

// The e2e server has no D1 binding and no Cloudflare env, so the loader
// returns the sample push results.
test.describe("admin push", () => {
  test("says what each push was followed by, above the send form", async ({ page }) => {
    await gotoAndHydrate(page, "/notifications");
    await expect(page.getByRole("heading", { level: 1, name: "Push" })).toBeVisible();
    await expect(page.getByText("sample data")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "Do pushes bring people back?" }),
    ).toBeVisible();
    await expect(
      page.getByRole("list", { name: "recent pushes" }).getByRole("listitem"),
    ).toHaveCount(7);
    await expect(page.getByLabel("title")).toBeVisible();
  });

  for (const width of [375, 412]) {
    test(`does not scroll sideways at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await gotoAndHydrate(page, "/notifications");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      ).toBeLessThanOrEqual(0);
    });
  }
});
