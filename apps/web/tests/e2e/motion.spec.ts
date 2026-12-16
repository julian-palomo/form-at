import { type Locator, type Page, expect, test } from "@playwright/test";
import { gotoAndHydrate } from "./_helpers";

// Motion budgets: the page change after a tap, the reduced-motion manifesto,
// and the border pulse that has to stop.

// The new page's fade (motion.pageChangeMs, 220ms) plus three frames at
// 60Hz (50ms) for it to start: the first frame after the mount can wait on
// work that isn't motion, such as the set page's priority artwork, which
// decodes synchronously. How long the page takes to mount after the tap is
// the route's loader and render, not motion, so it's left out.
const FADE_BUDGET_MS = 270;
const PULSE_STOPPED_BY_MS = 6000;

async function tapOrClick(target: Locator, isMobile: boolean, position?: { x: number; y: number }) {
  if (isMobile) await target.tap({ position });
  else await target.click({ position });
}

function navLink(page: Page, label: string): Locator {
  return page.getByRole("link", { name: label, exact: true }).filter({ visible: true }).first();
}

type Probe = { oldOpacityDrop: number; mountToOpaqueMs: number; opaqueAfter: number };

// Watches the next page change from inside the page. From the tap until the
// new heading mounts, the old page's opacity never goes down: no fade-out
// first (sampled each frame; it may still be finishing its own fade-in). From the mount, the fade is read off the
// animations on the heading and its ancestors: when the last of them ends,
// as scheduled on the document timeline, so a frame the dev server drops
// doesn't count as motion. `opaqueAfter` checks the heading really is at
// opacity 1 once they have. Opacity is the element's own times every
// ancestor's, from computed style.
async function startProbe(page: Page, heading: { tag: string; text?: string }) {
  await page.evaluate(({ tag, text }) => {
    const chain = (el: Element) => {
      const out: Element[] = [];
      for (let node: Element | null = el; node; node = node.parentElement) out.push(node);
      return out;
    };
    const effectiveOpacity = (el: Element) =>
      chain(el).reduce((o, node) => o * Number(getComputedStyle(node).opacity), 1);
    const findHeading = () =>
      [...document.querySelectorAll(tag)].find((el) => !text || el.textContent?.includes(text));
    const w = window as unknown as { __probe: Promise<Probe> };
    w.__probe = new Promise((resolve) => {
      document.addEventListener(
        "click",
        () => {
          const oldMain = document.querySelector("main");
          let oldOpacityDrop = 0;
          let lastOld = oldMain ? effectiveOpacity(oldMain) : 1;
          const sampleOld = () => {
            if (findHeading()) return;
            if (oldMain?.isConnected) {
              const now = effectiveOpacity(oldMain);
              oldOpacityDrop = Math.max(oldOpacityDrop, lastOld - now);
              lastOld = now;
            }
            requestAnimationFrame(sampleOld);
          };
          sampleOld();
          const onMount = async (el: Element) => {
            const mountedAt = performance.now();
            const nodes = new Set(chain(el));
            const anims = document
              .getAnimations()
              .filter(
                (a) => a.effect instanceof KeyframeEffect && nodes.has(a.effect.target as Element),
              );
            await Promise.all(anims.map((a) => a.ready));
            const ends = anims.map(
              (a) => Number(a.startTime) + Number(a.effect?.getComputedTiming().endTime),
            );
            await Promise.all(anims.map((a) => a.finished.catch(() => undefined)));
            // One more frame, so computed style has caught up with the end.
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            resolve({
              oldOpacityDrop,
              mountToOpaqueMs: Math.max(mountedAt, ...ends) - mountedAt,
              opaqueAfter: effectiveOpacity(el),
            });
          };
          const observer = new MutationObserver(() => {
            const el = findHeading();
            if (!el) return;
            observer.disconnect();
            void onMount(el);
          });
          observer.observe(document.body, { childList: true, subtree: true });
        },
        { capture: true, once: true },
      );
    });
  }, heading);
}

function readProbe(page: Page): Promise<Probe> {
  return page.evaluate(() => (window as unknown as { __probe: Promise<Probe> }).__probe);
}

test.describe("page change after a tap", () => {
  // Each target is visited once and left before the measured tap, so the
  // dev server has already served its route: a first visit's compile is not
  // the page change.
  test("a nav tab: no fade-out, and the new heading fades in within the budget", async ({
    page,
    isMobile,
  }) => {
    await gotoAndHydrate(page, "/");
    await tapOrClick(navLink(page, "djs"), isMobile);
    await expect(page).toHaveURL(/\/djs$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await startProbe(page, { tag: "h2", text: "system_architects" });
    await tapOrClick(navLink(page, "djs"), isMobile);
    const probe = await readProbe(page);
    expect(probe.oldOpacityDrop).toBe(0);
    expect(probe.mountToOpaqueMs).toBeLessThanOrEqual(FADE_BUDGET_MS);
    expect(probe.opaqueAfter).toBe(1);
  });

  test("a set card: no fade-out, and the set page's heading fades in within the budget", async ({
    page,
    isMobile,
  }) => {
    await gotoAndHydrate(page, "/sets");
    // The card's text side: its right side holds the play, share and save
    // buttons, which stop the tap from reaching the card.
    const card = page.locator("ul li [role='button']").first();
    const textSide = { x: 12, y: 12 };
    await tapOrClick(card, isMobile, textSide);
    await expect(page).toHaveURL(/\/sets\/[^/]+$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/sets$/);
    await startProbe(page, { tag: "h1" });
    await tapOrClick(card, isMobile, textSide);
    const probe = await readProbe(page);
    expect(probe.oldOpacityDrop).toBe(0);
    expect(probe.mountToOpaqueMs).toBeLessThanOrEqual(FADE_BUDGET_MS);
    expect(probe.opaqueAfter).toBe(1);
  });
});

test.describe("reduced motion", () => {
  // A context option in this Playwright version, not a test option.
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("the home manifesto is there whole, never typed", async ({ page }) => {
    await gotoAndHydrate(page, "/");
    // The home body mounts once the night is known (pending while the sale
    // is asked, up to 3s); the play button mounts with the manifesto.
    await expect(page.getByRole("button", { name: /play_latest|resume_signal|pause/ })).toBeVisible(
      { timeout: 10_000 },
    );
    // Typing takes ~18ms a character, seconds for the manifesto: 200ms only
    // passes if it was there at once. The span is the copy on screen; the
    // sr-only copy beside it is there in both modes.
    const manifesto = page.locator("span[aria-hidden='true']", {
      hasText: /^Based in Glasgow.*reconnect with the source\.$/,
    });
    await expect(manifesto).toBeVisible({ timeout: 200 });
    await expect(page.locator(".Typewriter")).toBeHidden({ timeout: 200 });
  });
});

test.describe("border pulse", () => {
  test("no border-pulse still runs 6s after /sets loads", async ({ page }) => {
    await gotoAndHydrate(page, "/sets");
    const loadedAt = Date.now();
    const runningPulses = () =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) =>
                a instanceof CSSAnimation &&
                a.animationName === "border-pulse" &&
                a.playState === "running",
            ).length,
      );
    // Control: the page does pulse, so zero later means it stopped.
    expect(await runningPulses()).toBeGreaterThan(0);
    await expect
      .poll(runningPulses, { timeout: PULSE_STOPPED_BY_MS - (Date.now() - loadedAt) })
      .toBe(0);
  });
});
