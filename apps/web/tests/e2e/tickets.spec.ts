import { expect, test } from "@playwright/test";
import { gotoAndHydrate } from "./_helpers";

// The e2e server runs outside Cloudflare, with no D1 binding and no Stripe
// secrets, so ticket sales are off: these check that the pages still render
// and that nothing for sale appears where sales aren't configured. The sales
// flow itself is covered by the unit tests; a real payment needs a test-mode
// purchase on a Preview deployment with the Stripe secrets set.

test.describe("tickets", () => {
  test("an event page renders without a buy block when sales are off", async ({ page }) => {
    await gotoAndHydrate(page, "/events");
    await page
      .getByRole("button", { name: /form:at 004/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/events\/format-004$/);
    await expect(page.getByRole("heading", { name: /form:at 004/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /buy ticket/i })).toHaveCount(0);
  });

  test("the return page explains an unknown checkout instead of failing", async ({ page }) => {
    await gotoAndHydrate(page, "/tickets/success?session_id=cs_test_unknown");
    await expect(page.getByText(/we can't find this checkout/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /events/i }).first()).toBeVisible();
  });

  test("the tickets page shows an empty device with no recover form while nothing is on sale", async ({
    page,
  }) => {
    await gotoAndHydrate(page, "/tickets");
    await expect(page.getByRole("heading", { name: /your tickets/i })).toBeVisible();
    // Sales are off outside Cloudflare, so the top line says the sale is
    // coming while a night is announced, and that nothing is on sale once
    // every night in events.ts has ended. Which one shows depends on the date.
    await expect(page.getByText(/go on sale soon|no tickets on sale right now/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /send my tickets/i })).toHaveCount(0);
  });

  test("leaving Stripe with its back arrow lands on the event page, or on the events list for an unknown event", async ({
    page,
  }) => {
    // A full page load, as Stripe's redirect is. An unknown order calls
    // nothing, so this needs no Stripe; it proves the route wins over
    // `/tickets/$token` and that the redirect works on the server.
    await gotoAndHydrate(
      page,
      "/tickets/cancel?event=format-004&order=00000000-0000-4000-8000-000000000000",
    );
    await expect(page).toHaveURL(/\/events\/format-004$/);
    await expect(page.getByRole("heading", { name: /form:at 004/i })).toBeVisible();

    await gotoAndHydrate(page, "/tickets/cancel?event=no-such-night&order=x");
    await expect(page).toHaveURL(/\/events$/);
  });

  test("a ticket link that doesn't verify is a 404", async ({ page }) => {
    await gotoAndHydrate(
      page,
      "/tickets/00000000-0000-4000-8000-000000000000.q1w2e3r4t5y6u7i8o9p0a1s2d3f4g5h6j7k8l9z0x1c",
    );
    await expect(page.getByText(/SIGNAL_LOST/)).toBeVisible();
    await gotoAndHydrate(page, "/tickets/not-a-token");
    await expect(page.getByText(/SIGNAL_LOST/)).toBeVisible();
  });
});
