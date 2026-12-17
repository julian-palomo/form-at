import { motion } from "@form-at/ui/tokens";
import { afterEach, describe, expect, it, vi } from "vitest";
import { riseBlocks } from "~/utils/riseBlocks";

// A page as the routes render it: a JSON-LD script and one wrapper around
// the page's blocks.
function page(blockCount: number) {
  const main = document.createElement("main");
  main.innerHTML = `<script type="application/ld+json">{}</script><div class="flex-1">${"<section><p>x</p></section>".repeat(blockCount)}</div>`;
  document.body.append(main);
  return { main, blocks: [...main.querySelectorAll("section")] };
}

function animationEnd(target: Element, animationName: string) {
  const event = new Event("animationend", { bubbles: true });
  Object.defineProperty(event, "animationName", { value: animationName });
  target.dispatchEvent(event);
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("riseBlocks", () => {
  it("marks the blocks under the wrapper, 35ms apart, and the 6th on with the 5th", () => {
    const { main, blocks } = page(7);
    riseBlocks(main);
    const step = motion.blockStaggerMs;
    const last = (motion.blockStaggerCount - 1) * step;
    expect(blocks.map((b) => b.hasAttribute("data-rise"))).toEqual(Array(7).fill(true));
    expect(blocks.map((b) => b.style.getPropertyValue("--rise-delay"))).toEqual([
      "0ms",
      `${step}ms`,
      `${2 * step}ms`,
      `${3 * step}ms`,
      `${last}ms`,
      `${last}ms`,
      `${last}ms`,
    ]);
    expect(main.querySelector("script")?.hasAttribute("data-rise")).toBe(false);
  });

  it("takes the marks off a block when its own rise ends, not when a child's animation does", () => {
    const { main, blocks } = page(2);
    riseBlocks(main);
    const [block] = blocks;
    if (!block) throw new Error("no block");
    const child = block.querySelector("p");
    if (!child) throw new Error("no child");
    animationEnd(child, "card-in");
    expect(block.hasAttribute("data-rise")).toBe(true);
    animationEnd(block, "block-rise");
    expect(block.hasAttribute("data-rise")).toBe(false);
    expect(block.style.getPropertyValue("--rise-delay")).toBe("");
  });

  it("marks nothing with reduced motion", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) => ({ matches: query.includes("reduce") }) as MediaQueryList,
    );
    const { main, blocks } = page(3);
    riseBlocks(main);
    expect(blocks.some((b) => b.hasAttribute("data-rise"))).toBe(false);
  });

  it("leaves a block with its own inline animation alone", () => {
    const { main, blocks } = page(3);
    const [, cta] = blocks;
    if (!cta) throw new Error("no block");
    cta.style.animationDelay = "220ms";
    riseBlocks(main);
    expect(cta.hasAttribute("data-rise")).toBe(false);
    expect(blocks.filter((b) => b.hasAttribute("data-rise"))).toHaveLength(2);
  });

  it("takes the marks off a block whose rise is cancelled", () => {
    const { main, blocks } = page(2);
    riseBlocks(main);
    const [block] = blocks;
    if (!block) throw new Error("no block");
    const event = new Event("animationcancel", { bubbles: true });
    Object.defineProperty(event, "animationName", { value: "block-rise" });
    block.dispatchEvent(event);
    expect(block.hasAttribute("data-rise")).toBe(false);
  });

  it("takes the marks off a block that never animates, once its rise would be over", () => {
    vi.useFakeTimers();
    const { main, blocks } = page(2);
    riseBlocks(main);
    vi.advanceTimersByTime(motion.blockStaggerMs + motion.blockRiseMs + 1000);
    expect(blocks.some((b) => b.hasAttribute("data-rise"))).toBe(false);
    vi.useRealTimers();
  });
});
