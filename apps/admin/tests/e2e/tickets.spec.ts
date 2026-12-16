import { expect, test } from "@playwright/test";
import { gotoAndHydrate } from "./_helpers";

// The e2e server runs outside Cloudflare, so /tickets renders data/sales.ts's
// sample nights (marked "sample data") instead of reading D1: Form:at 004
// with its sale open, the default, and a past Form:at 003.
test.describe("admin nights page", () => {
  test("shows the sale of the night to come, and its orders behind the fold", async ({ page }) => {
    await gotoAndHydrate(page, "/tickets");
    await expect(page.getByRole("heading", { level: 1, name: "Nights" })).toBeVisible();
    await expect(page.getByText("sample data", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "004 · 5 Dec" })).toHaveAttribute(
      "aria-current",
      "true",
    );

    // Sample data: 3 sold (Isla's order), 145 left online, £30 from the one paid order.
    await expect(
      page.getByRole("heading", { level: 2, name: "How is the sale going?" }),
    ).toBeVisible();
    const answers = page.getByTestId("answer");
    await expect(answers.nth(0)).toContainText("3 tickets sold for Form:at 004, 145 left online");
    await expect(answers.nth(1)).toContainText("£30 from tickets sold online");
    await expect(page.getByRole("list", { name: "Tickets sold at each price" })).toContainText(
      "second · 2 held3 of 15",
    );

    const orders = page.getByRole("listitem").filter({ hasText: "@example.com" });
    await expect(orders).toHaveCount(0);
    await page.getByRole("button", { name: "Show the 5 orders" }).click();
    await expect(orders).toHaveCount(5);
    await expect(orders.first()).toContainText("Morven Bell");
    await expect(orders.first()).toContainText("holding until");
    await expect(page.getByText("1 of 3 in")).toBeVisible();
    await expect(page.getByText("lapsed")).toBeVisible();
  });

  test("asks the five questions of a past night", async ({ page }) => {
    await gotoAndHydrate(page, "/tickets?night=format-003");
    for (const question of [
      "How did the night go?",
      "How much money came in?",
      "When were the tickets bought?",
      "When did people arrive?",
      "Do people repeat between nights?",
    ]) {
      await expect(page.getByRole("heading", { level: 2, name: question })).toBeVisible();
    }
    await expect(page.getByTestId("answer")).toHaveCount(5);
    await expect(page.getByText("How to read it.")).toHaveCount(5);
    await expect(page.getByRole("button", { name: "Show the 2 orders" })).toBeVisible();
  });

  test("changes night from the picker", async ({ page }) => {
    await gotoAndHydrate(page, "/tickets");
    await page.getByRole("link", { name: "003 · 28 Aug" }).click();
    await expect(page).toHaveURL(/night=format-003/);
    await expect(
      page.getByRole("heading", { level: 2, name: "How did the night go?" }),
    ).toBeVisible();
  });

  test("falls back to the default night for a night that does not exist", async ({ page }) => {
    await gotoAndHydrate(page, "/tickets?night=format-999");
    await expect(page.getByRole("link", { name: "004 · 5 Dec" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  for (const width of [375, 412]) {
    for (const path of ["/tickets", "/tickets?night=format-003"]) {
      test(`does not scroll sideways at ${width}px on ${path}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await gotoAndHydrate(page, path);
        const sideways = () =>
          page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(await sideways()).toBeLessThanOrEqual(0);
        await page.getByRole("button", { name: /^Show the \d+ orders$/ }).click();
        expect(await sideways()).toBeLessThanOrEqual(0);
      });
    }
  }
});
