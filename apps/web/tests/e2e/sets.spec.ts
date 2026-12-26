import { expect, test } from "@playwright/test";
import { gotoAndHydrate } from "./_helpers";

test.describe("sets page", () => {
  test("the figures change without a reload, and nothing moves", async ({ page }) => {
    let plays = 41;
    await page.route("**/api/figures", (route) =>
      route.fulfill({
        json: { totalPlays: plays, totalSeconds: 3600, countryCount: 5, isSampleData: true },
      }),
    );
    await gotoAndHydrate(page, "/sets");
    await expect(page.getByText("41", { exact: true })).toBeVisible();
    const height = () => page.evaluate(() => document.documentElement.scrollHeight);
    const before = await height();
    plays = 42;
    await expect(page.getByText("42", { exact: true })).toBeVisible({ timeout: 15_000 });
    expect(await height()).toBe(before);
  });

  test("lists the newest night under its heading, with at least one card", async ({ page }) => {
    await gotoAndHydrate(page, "/sets");
    // Scoped to the heading role, not getByText: a night's name can also be
    // part of a card's button label, and getByText would then match several
    // elements and fail strict mode.
    await expect(page.getByRole("heading", { name: /Form:at 003/ })).toBeVisible();
    const setCards = page.locator("ul li").filter({ has: page.getByRole("button") });
    await expect(setCards.first()).toBeVisible();
  });

  // Regression lock for the first-visit hydration bug: persist's merge crashes
  // on an empty localStorage (fresh profile), `hasHydrated` never flips, and
  // every useStoreHydrated()-gated surface — including
  // these save-for-offline buttons — stayed hidden until a manual reload
  // created the storage key. Playwright gives each test a fresh context (no
  // localStorage) and the dev server doesn't serve the SW, so a plain goto
  // IS a first visit. The `data-hydrated` marker can't catch this class of
  // bug — HydrateStore stamps it whether or not persist rehydration
  // succeeded; only the gated button itself proves the gate opened.
  test("first visit (fresh profile): save-for-offline buttons appear without a reload", async ({
    page,
  }) => {
    await gotoAndHydrate(page, "/sets");
    await expect(
      page.getByRole("button", { name: /save .* for offline listening/i }).first(),
    ).toBeVisible();
  });

  test("[ info ] link goes to the set detail page", async ({ page }) => {
    await gotoAndHydrate(page, "/sets");
    await page.locator("ul li > div[role='button']").first().click();
    await expect(page).toHaveURL(/\/sets\/.+/);
    await expect(page.getByRole("link", { name: /sets_archive/i })).toBeVisible();
  });

  // The offline-click-nav fallback (fetchAllSetsForRoute/fetchSetForRoute in
  // ~/data/sets) is deliberately NOT e2e-tested here, because Playwright drives
  // the DEV server and offline can't be faked there without hitting a
  // dev-only failure that swamps what's under test.
  //
  // The mechanism: Vite dev serves unbundled native ESM, one request per
  // module, so going offline fails whichever imports haven't loaded yet — and a
  // failed import anywhere in a route's transitive graph fails the WHOLE route
  // component, not just that sub-tree. SaveForOfflineIconButton's chain
  // (SaveGateModal/useOfflineDownload) is enough to take out all of /sets.
  // Production doesn't behave this way: the service worker precaches the built,
  // hashed chunks, so the route's graph is already local. It is a limitation of
  // testing offline against dev, not a bug in the app — see docs/TECH_DEBT.md item
  // 27 for what it would take to cover this properly.
  //
  // Covered instead where it can be exercised honestly: tests/unit/data/
  // sets.test.ts mocks fetchAllSets/fetchSetForDetailPage to reject and asserts
  // the wrapper still resolves to the snapshot. Same code path, no dependence
  // on dev's module graph.

  // The search field and the filters stay at the top while the list scrolls.
  // That holds only while no ancestor of the block is a scroll container:
  // SwipeNavigator's wrapper has to clip with `overflow-x: clip`.
  test.describe("at phone width", () => {
    test.use({ viewport: { width: 375, height: 667 } });

    test("the search field stays at the top while the list scrolls", async ({ page }) => {
      await gotoAndHydrate(page, "/sets");
      const field = page.getByRole("searchbox", { name: /search sets/i });
      const before = await field.boundingBox();
      expect(before?.y).toBeGreaterThan(100);
      await page.evaluate(() => window.scrollTo(0, 600));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);

      // The block is pinned at 0 (no safe-area inset in a test browser); the
      // field sits under its 12px padding and its own 1px border.
      const after = await field.boundingBox();
      expect(after?.y).toBeGreaterThanOrEqual(12);
      expect(after?.y).toBeLessThanOrEqual(14);
      await expect(field).toBeInViewport();
    });

    // Opening a panel makes the pinned block taller, and a browser that
    // anchors the scroll moves the page by itself to keep the list in place.
    // Only the visitor's own scroll folds the panel.
    test("a panel opens while the block is pinned, and folds once the visitor scrolls on", async ({
      page,
    }) => {
      await gotoAndHydrate(page, "/sets");
      await page.evaluate(() => window.scrollTo(0, 600));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);

      const djs = page.getByRole("button", { name: /^djs/ });
      await djs.click();
      const row = page.getByRole("group", { name: "Filter by DJ" });
      await expect(row.getByRole("button").first()).toBeInViewport();
      // Past the fold's own animation, the panel is still open.
      await page.waitForTimeout(600);
      await expect(djs).toHaveAttribute("aria-expanded", "true");

      // One panel folds as the other unfolds, and the second stays open too.
      const events = page.getByRole("button", { name: /^events/ });
      await events.click();
      await page.waitForTimeout(600);
      await expect(events).toHaveAttribute("aria-expanded", "true");
      await expect(djs).toHaveAttribute("aria-expanded", "false");

      await page.evaluate(() => window.scrollBy(0, 200));
      await expect(events).toHaveAttribute("aria-expanded", "false");
    });

    test("at the page's start a panel folds on the first scroll past it", async ({ page }) => {
      await gotoAndHydrate(page, "/sets");
      const djs = page.getByRole("button", { name: /^djs/ });
      await djs.click();
      await expect(djs).toHaveAttribute("aria-expanded", "true");
      await page.evaluate(() => window.scrollBy(0, 200));
      await expect(djs).toHaveAttribute("aria-expanded", "false");
    });

    test("a swipe on the list still changes tab", async ({ page }) => {
      await gotoAndHydrate(page, "/sets");
      await page.mouse.move(320, 500);
      await page.mouse.down();
      await page.mouse.move(60, 500, { steps: 10 });
      await page.mouse.up();
      await expect(page).toHaveURL(/\/djs$/);
    });

    test("a drag on the DJ row scrolls nothing but the row, and never changes tab", async ({
      page,
    }) => {
      await gotoAndHydrate(page, "/sets");
      await page.getByRole("button", { name: "djs", exact: true }).click();
      const row = page.getByRole("group", { name: /filter by dj/i });
      await expect(row).toBeVisible();
      const box = await row.boundingBox();
      if (!box) throw new Error("no DJ row");

      // More DJs than fit: the row has somewhere to scroll to.
      const overflow = await row.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(overflow).toBeGreaterThan(0);
      await row.evaluate((el) => el.scrollTo({ left: 80 }));
      expect(await row.evaluate((el) => el.scrollLeft)).toBe(80);

      // The row unfolds over 300ms, clipped until it is open: wait until the
      // point the drag starts from is the row itself, not the list under it.
      const y = box.y + box.height / 2;
      await expect
        .poll(() => row.evaluate((el, at) => el.contains(document.elementFromPoint(320, at)), y))
        .toBe(true);
      await page.mouse.move(320, y);
      await page.mouse.down();
      await page.mouse.move(60, y, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(600);
      await expect(page).toHaveURL(/\/sets$/);
    });
  });
});
