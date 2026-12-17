import { motion } from "@form-at/ui/tokens";
import { type Locator, type Page, expect, test } from "@playwright/test";
import { gotoAndHydrate, mockAudio } from "./_helpers";

// Motion budgets: the page change after a tap, the reduced-motion page, the
// border pulse that has to stop, and the wordmark entrance.

// The heading's block rises over blockRiseMs after its stagger delay, plus
// three frames at 60Hz (50ms) for it to start: the first frame after the
// mount can wait on work that isn't motion, such as the set page's priority
// artwork, which decodes synchronously. How long the page takes to mount
// after the tap is the route's loader and render, not motion, so it's left
// out.
const START_FRAMES_MS = 50;
const fadeBudgetMs = (riseDelayMs: number) => riseDelayMs + motion.blockRiseMs + START_FRAMES_MS;
const PULSE_STOPPED_BY_MS = 6000;

async function tapOrClick(target: Locator, isMobile: boolean, position?: { x: number; y: number }) {
  if (isMobile) await target.tap({ position });
  else await target.click({ position });
}

function navLink(page: Page, label: string): Locator {
  return page.getByRole("link", { name: label, exact: true }).filter({ visible: true }).first();
}

// The animations on the page, named so a failure says which: CSS animations
// by name, transitions by property. With reduced motion every CSS animation
// and transition lasts 0.01ms (tokens.css), so this settles to empty once
// nothing new starts, even when a headless playback error flips the player's
// state and colours for a moment after the tap. What would never settle is a
// fill or a held Web Animation, which is what these tests are after.
function runningAnimations(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    document
      .getAnimations()
      .map((a) =>
        a instanceof CSSAnimation
          ? a.animationName
          : a instanceof CSSTransition
            ? `transition:${a.transitionProperty}`
            : "script",
      ),
  );
}

async function expectNoAnimations(page: Page) {
  await expect.poll(() => runningAnimations(page), { timeout: 2000 }).toEqual([]);
}

type Probe = {
  oldOpacityDrop: number;
  mountToOpaqueMs: number;
  opaqueAfter: number;
  riseDelayMs: number;
};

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
    // Never the leaving page's copy (PageLeave), which is aria-hidden.
    const findHeading = () =>
      [...document.querySelectorAll(tag)].find(
        (el) => !el.closest('[aria-hidden="true"]') && (!text || el.textContent?.includes(text)),
      );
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
            // Read now: riseBlocks takes the mark off when the rise ends.
            const block = el.closest("[data-rise]") as HTMLElement | null;
            const riseDelayMs = Number.parseFloat(
              block?.style.getPropertyValue("--rise-delay") || "0",
            );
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
              riseDelayMs,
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
    expect(probe.mountToOpaqueMs).toBeLessThanOrEqual(fadeBudgetMs(probe.riseDelayMs));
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
    expect(probe.mountToOpaqueMs).toBeLessThanOrEqual(fadeBudgetMs(probe.riseDelayMs));
    expect(probe.opaqueAfter).toBe(1);
  });
});

test.describe("page leave", () => {
  test("the leaving page's copy is hidden, inert, no second main, and carries no id, data-testid or for", async ({
    page,
    isMobile,
  }) => {
    await gotoAndHydrate(page, "/");
    // Catch the copy the moment it's added: it lives for pageLeaveMs.
    await page.evaluate(() => {
      const w = window as unknown as { __copy: Promise<Record<string, unknown>> };
      w.__copy = new Promise((resolve) => {
        new MutationObserver((records, observer) => {
          for (const record of records) {
            for (const node of record.addedNodes) {
              if (!(node instanceof HTMLElement) || !node.inert) continue;
              observer.disconnect();
              resolve({
                mains: document.querySelectorAll("main").length,
                ariaHidden: node.getAttribute("aria-hidden"),
                inert: node.inert,
                marked: node.querySelectorAll("[id], [data-testid], [for]").length,
                markedItself: ["id", "data-testid", "for"].some((a) => node.hasAttribute(a)),
              });
            }
          }
        }).observe(document.body, { childList: true });
      });
    });
    await tapOrClick(navLink(page, "events"), isMobile);
    const copy = await page.evaluate(
      () => (window as unknown as { __copy: Promise<Record<string, unknown>> }).__copy,
    );
    expect(copy).toEqual({
      mains: 1,
      ariaHidden: "true",
      inert: true,
      marked: 0,
      markedItself: false,
    });
  });
});

test.describe("page leave's cards", () => {
  test("keep their opacity as the copy starts to fade, not replaying their entry", async ({
    page,
    isMobile,
  }) => {
    await gotoAndHydrate(page, "/sets");
    // Let the page's own entry finish, so the cards stand at opacity 1.
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.querySelectorAll("main li > *")].every(
            (card) => getComputedStyle(card).opacity === "1",
          ),
        ),
      )
      .toBe(true);
    await page.evaluate(() => {
      const w = window as unknown as { __cardOpacities: Promise<string[]> };
      w.__cardOpacities = new Promise((resolve) => {
        new MutationObserver((records, observer) => {
          for (const record of records) {
            for (const node of record.addedNodes) {
              if (!(node instanceof HTMLElement) || !node.inert) continue;
              observer.disconnect();
              resolve(
                [...node.querySelectorAll("li > *")].map((card) => getComputedStyle(card).opacity),
              );
            }
          }
        }).observe(document.body, { childList: true });
      });
    });
    await tapOrClick(navLink(page, "djs"), isMobile);
    const opacities = await page.evaluate(
      () => (window as unknown as { __cardOpacities: Promise<string[]> }).__cardOpacities,
    );
    expect(opacities.length).toBeGreaterThan(0);
    expect(opacities.every((o) => o === "1")).toBe(true);
  });
});

test.describe("reduced motion", () => {
  // A context option in this Playwright version, not a test option.
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("the first visit runs no animation", async ({ page }) => {
    await gotoAndHydrate(page, "/");
    await expectNoAnimations(page);
  });

  test("a nav tab tap runs no animation", async ({ page, isMobile }) => {
    await gotoAndHydrate(page, "/");
    await tapOrClick(navLink(page, "djs"), isMobile);
    await expect(page.getByRole("heading", { name: /system_architects/ })).toBeVisible();
    await expectNoAnimations(page);
  });

  test("a press on ▶ starts the set and runs no animation", async ({ page, isMobile }) => {
    await mockAudio(page);
    await gotoAndHydrate(page, "/sets");
    const play = page.getByRole("button", { name: "Play set", exact: true }).first();
    await tapOrClick(play, isMobile);
    // The press loaded the set: the player's controls are up. Headless
    // browsers may report a playback error on the one-frame fixture, so
    // either label will do.
    await expect(page.getByRole("button", { name: /^(Pause|Play)$/ }).first()).toBeVisible({
      timeout: 10_000,
    });
    await expectNoAnimations(page);
  });

  test("a held press on ▶ runs no animation on it", async ({ page }) => {
    await gotoAndHydrate(page, "/sets");
    const play = page.getByRole("button", { name: "Play set", exact: true }).first();
    await play.hover();
    await page.mouse.down();
    await expect(play).toHaveAttribute("data-pressed");
    // usePress's scale is a Web Animation (not a CSS one), held with a fill
    // while pressed: with reduced motion there must be none. The hover's
    // 0.01ms colour transition is CSS and doesn't count.
    const scripted = (el: Element) =>
      el
        .getAnimations()
        .filter((a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition)).length;
    expect(await play.evaluate(scripted)).toBe(0);
    await page.mouse.up();
  });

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

test.describe("pulse on view", () => {
  test("a set card's ▶ doesn't pulse again when it comes back into view", async ({ page }) => {
    await gotoAndHydrate(page, "/sets");
    const play = page.getByRole("button", { name: "Play set", exact: true }).first();
    const pulses = () =>
      play.evaluate(
        (el) =>
          el
            .getAnimations()
            .filter((a) => a instanceof CSSAnimation && a.animationName === "border-pulse").length,
      );
    // Its load pulse runs and ends on its own.
    await expect.poll(pulses, { timeout: PULSE_STOPPED_BY_MS }).toBe(0);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(play).not.toBeInViewport();
    await play.scrollIntoViewIfNeeded();
    await expect(play).toBeInViewport();
    expect(await pulses()).toBe(0);
  });
});

test.describe("wordmark entrance", () => {
  test("runs on a page load and not on an in-app return to /", async ({ page, isMobile }) => {
    // Recorded from before any page script, so an entrance that ends before
    // the test looks still counts.
    await page.addInitScript(() => {
      const w = window as unknown as { __started: string[] };
      w.__started = [];
      document.addEventListener(
        "animationstart",
        (e) => w.__started.push((e as AnimationEvent).animationName),
        true,
      );
    });
    const started = () =>
      page.evaluate(() => (window as unknown as { __started: string[] }).__started);
    await gotoAndHydrate(page, "/");
    await expect.poll(started).toContain("wordmark-on");

    await page.evaluate(() => {
      (window as unknown as { __started: string[] }).__started = [];
    });
    await tapOrClick(navLink(page, "events"), isMobile);
    await expect(page).toHaveURL(/\/events$/);
    await tapOrClick(navLink(page, "home"), isMobile);
    await expect(page).toHaveURL(/\/$/);
    expect(await started()).not.toContain("wordmark-on");
  });
});

test.describe("the sets page's pinned filters", () => {
  const search = (page: Page) => page.getByRole("searchbox", { name: /search sets/i });
  // Scrolls on until the field sits at the top: the list may still be
  // rendering, and a single scroll could stop short of a page that grows.
  const scrollUntilPinned = (page: Page) =>
    expect
      .poll(async () => {
        await page.evaluate(() => window.scrollBy(0, 400));
        return (await search(page).boundingBox())?.y ?? -1;
      })
      .toBeLessThan(80);

  test("still pin after the page has risen in", async ({ page, isMobile }) => {
    await gotoAndHydrate(page, "/");
    await tapOrClick(navLink(page, "sets"), isMobile);
    await expect(search(page)).toBeVisible();
    await expect.poll(() => page.locator("[data-rise]").count()).toBe(0);
    await scrollUntilPinned(page);
    await expect(search(page)).toBeInViewport();
  });

  test("leave no second bar on screen while the old page fades", async ({ page, isMobile }) => {
    await gotoAndHydrate(page, "/sets");
    await scrollUntilPinned(page);
    // Count the search fields on screen every frame while the copy is up.
    await page.evaluate(() => {
      const w = window as unknown as { __mostBars: Promise<number> };
      w.__mostBars = new Promise((resolve) => {
        let most = 0;
        let copySeen = false;
        const frame = () => {
          const copy = document.querySelector("body > [inert]");
          if (copy) copySeen = true;
          const onScreen = [...document.querySelectorAll('input[type="search"]')].filter((el) => {
            const box = el.getBoundingClientRect();
            const seen = getComputedStyle(el).visibility !== "hidden";
            return seen && box.bottom > 0 && box.top < window.innerHeight && box.width > 0;
          }).length;
          most = Math.max(most, onScreen);
          if (copySeen && !copy) resolve(most);
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
    });
    await tapOrClick(page.locator("ul li [role='button']").first(), isMobile, { x: 12, y: 12 });
    const most = await page.evaluate(
      () => (window as unknown as { __mostBars: Promise<number> }).__mostBars,
    );
    expect(most).toBeLessThanOrEqual(1);
  });
});
