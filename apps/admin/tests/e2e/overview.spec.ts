import { expect, test } from "@playwright/test";
import { gotoAndHydrate } from "./_helpers";

// The e2e server has no D1 binding and no Cloudflare env, so the loader
// returns the sample Overview: these check the page as a whole with it.
test.describe("admin overview", () => {
  test("opens with now and answers the five questions with sample data", async ({ page }) => {
    await gotoAndHydrate(page, "/dashboard");
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    await expect(page.getByText("sample data")).toBeVisible();
    for (const question of [
      "What is happening now?",
      "Are we growing?",
      "Is the music being listened to?",
      "Are people coming?",
      "What do people like most?",
      "How did the last night go?",
    ]) {
      await expect(page.getByRole("heading", { level: 2, name: question })).toBeVisible();
    }
  });

  test("switches the charts between weeks and days", async ({ page }) => {
    await gotoAndHydrate(page, "/dashboard");
    const visits = page.getByRole("group", { name: "Visits each week" });
    await expect(visits.getByRole("button")).toHaveCount(8);

    await page.getByRole("button", { name: "days", exact: true }).click();
    await expect(page.getByRole("button", { name: "days", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const daily = page.getByRole("group", { name: "Visits each day" });
    await expect(daily.getByRole("button")).toHaveCount(56);
  });

  test("says what a bar holds when it takes the focus", async ({ page }) => {
    await gotoAndHydrate(page, "/dashboard");
    const visits = page.getByRole("group", { name: "Visits each week" });
    await visits.getByRole("button").first().focus();
    await expect(visits.getByRole("status")).toContainText(/visits/);
  });

  test("leads to the music and nights sections", async ({ page }) => {
    await gotoAndHydrate(page, "/dashboard");
    await page.getByRole("link", { name: "More in Music →" }).click();
    await expect(page).toHaveURL(/\/sets$/);
  });

  test("coming back waits for new numbers instead of showing the last visit's", async ({
    page,
  }) => {
    await gotoAndHydrate(page, "/dashboard");
    await page.getByRole("link", { name: "More in Music →" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Music" })).toBeVisible();

    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    await page.route("**/_serverFn/**", async (route) => {
      held += 1;
      await released;
      await route.continue();
    });
    await page.goBack();
    await expect.poll(() => held).toBeGreaterThan(0);
    const now = page.getByRole("heading", { level: 2, name: "What is happening now?" });
    await expect(now).toBeHidden();
    release();
    await expect(now).toBeVisible();
  });

  for (const width of [375, 412]) {
    test(`does not scroll sideways at ${width}px, by weeks or by days`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await gotoAndHydrate(page, "/dashboard");
      const sideways = () =>
        page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(await sideways()).toBeLessThanOrEqual(0);
      const switchBox = await page.getByRole("group", { name: "bars per" }).boundingBox();
      if (!switchBox) throw new Error("weeks/days switch not rendered");
      expect(switchBox.x).toBeGreaterThanOrEqual(0);
      expect(switchBox.x + switchBox.width).toBeLessThanOrEqual(width);
      await page.getByRole("button", { name: "days", exact: true }).click();
      expect(await sideways()).toBeLessThanOrEqual(0);
    });
  }
});
