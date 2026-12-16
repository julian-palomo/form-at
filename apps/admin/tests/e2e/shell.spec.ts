import { expect, test } from "@playwright/test";
import { gotoAndHydrate } from "./_helpers";

// The e2e server has no Access identity, so the viewer is an admin: these
// cover the admin's phone shell. A door-only person's shell is covered by
// tests/unit/components/PhoneNav.test.tsx.
test.describe("admin shell on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("shows the bottom bar and does not scroll sideways", async ({ page }) => {
    await gotoAndHydrate(page, "/dashboard");
    const bar = page.getByRole("navigation", { name: "sections" });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(sideways).toBeLessThanOrEqual(0);
  });

  test("keeps the door's scan button clear of the bottom bar", async ({ page }) => {
    await gotoAndHydrate(page, "/door");
    const scan = await page.getByRole("button", { name: "scan" }).boundingBox();
    const bar = await page.getByRole("navigation", { name: "sections" }).boundingBox();
    if (!scan || !bar) throw new Error("scan button or bottom bar not rendered");
    expect(scan.y + scan.height).toBeLessThanOrEqual(bar.y);
    expect(bar.y + bar.height).toBeLessThanOrEqual(667);
  });

  test("opens push and links from More", async ({ page }) => {
    await gotoAndHydrate(page, "/dashboard");
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("link", { name: "Links" }).click();
    await expect(page).toHaveURL(/\/links$/);
    await expect(page.getByRole("button", { name: "More" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });
});
