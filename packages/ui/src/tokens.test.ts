import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { colors, motion } from "./tokens";

function parseThemeColors(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/--color-(\w+):\s*(#[0-9a-fA-F]{3,8})/g)) {
    const [, name, hex] = m;
    if (name && hex) out[name] = hex.toLowerCase();
  }
  return out;
}

describe("design tokens stay in sync", () => {
  it("tokens.css @theme colors match tokens.ts colors exactly", () => {
    const css = readFileSync(join(import.meta.dirname, "tokens.css"), "utf-8");
    const cssColors = parseThemeColors(css);
    const jsColors = Object.fromEntries(
      Object.entries(colors).map(([k, v]) => [k, v.toLowerCase()]),
    );
    expect(cssColors).toEqual(jsColors);
  });
});

// "fade-in 220ms ease-out" or "border-pulse 2000ms ease-in-out 2": the
// duration in ms, and the iteration count when there is one.
function parseAnimateToken(css: string, name: string): { ms: number; iterations?: string } {
  const m = css.match(
    new RegExp(`--animate-${name}:\\s*[\\w-]+\\s+(\\d+)ms[^;]*?(\\s(\\d+|infinite))?;`),
  );
  if (!m?.[1]) throw new Error(`--animate-${name} not found in tokens.css`);
  return { ms: Number(m[1]), iterations: m[3] };
}

describe("motion tokens stay in sync", () => {
  const css = readFileSync(join(import.meta.dirname, "tokens.css"), "utf-8");

  it.each([
    ["fade-in", motion.pageChangeMs],
    ["first-visit-in", motion.firstVisitMs],
    ["modal-in", motion.modalInMs],
    ["card-in", motion.cardInMs],
    ["border-pulse", motion.borderPulseCycleMs],
    ["blink", motion.blinkCycleMs],
    ["block-rise", motion.blockRiseMs],
    ["ripple", motion.rippleMs],
    ["wordmark-on", motion.wordmarkOnMs],
  ])("--animate-%s lasts the same as tokens.ts", (name, ms) => {
    expect(parseAnimateToken(css, name).ms).toBe(ms);
  });

  it("the border pulse runs a fixed number of cycles, never forever", () => {
    expect(parseAnimateToken(css, "border-pulse").iterations).toBe(
      String(motion.borderPulseCycles),
    );
    expect(motion.borderPulseCycles * motion.borderPulseCycleMs).toBeLessThanOrEqual(5000);
  });

  it("the blink runs a fixed number of cycles, never forever", () => {
    expect(parseAnimateToken(css, "blink").iterations).toBe(String(motion.blinkCycles));
    expect(motion.blinkCycles * motion.blinkCycleMs).toBeLessThanOrEqual(5000);
  });

  it("the bracket press uses the same timing as tokens.ts", () => {
    expect(css).toContain(`--press-in-ms: ${motion.pressInMs}ms;`);
    expect(css).toContain(`--press-out-ms: ${motion.pressOutMs}ms;`);
    expect(css).toContain(`--press-out-easing: ${motion.pressOutEasing};`);
  });
});
