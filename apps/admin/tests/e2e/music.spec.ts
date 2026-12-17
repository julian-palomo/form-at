import { expect, test } from "@playwright/test";
import { gotoAndHydrate } from "./_helpers";

// The e2e server has no D1 binding and no Cloudflare env, so the loader
// returns the sample Music data: these check the page as a whole with it.
test.describe("admin music", () => {
  test("answers the six questions with sample data, above the upload form", async ({ page }) => {
    await gotoAndHydrate(page, "/sets");
    await expect(page.getByRole("heading", { level: 1, name: "Music" })).toBeVisible();
    await expect(page.getByText("sample data")).toBeVisible();
    for (const question of [
      "How much is listened?",
      "Which set is liked most?",
      "Where is it listened from?",
      "Where do people share and save from?",
      "When do people listen?",
      "At which minute do people leave a set?",
    ]) {
      await expect(page.getByRole("heading", { level: 2, name: question })).toBeVisible();
    }
    await page.getByRole("link", { name: "upload a set" }).click();
    await expect(page).toHaveURL(/\/sets#upload$/);
    await expect(page.locator("#upload")).toBeInViewport();
  });

  test("switches the hours chart between weeks and days", async ({ page }) => {
    await gotoAndHydrate(page, "/sets");
    await expect(
      page.getByRole("group", { name: "Hours listened each week" }).getByRole("button"),
    ).toHaveCount(8);
    await page.getByRole("button", { name: "days", exact: true }).click();
    await expect(
      page.getByRole("group", { name: "Hours listened each day" }).getByRole("button"),
    ).toHaveCount(56);
  });

  for (const width of [375, 412]) {
    test(`does not scroll sideways at ${width}px, by weeks or by days`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await gotoAndHydrate(page, "/sets");
      const sideways = () =>
        page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(await sideways()).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: "days", exact: true }).click();
      expect(await sideways()).toBeLessThanOrEqual(0);
    });
  }
});
