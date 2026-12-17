import { act, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NavCursor } from "~/components/NavCursor";

// jsdom lays nothing out: boxes are stubbed per element, and the bar has a
// 1px top border (clientTop) like the bottom nav's border-t.
function stubBox(el: Element, left: number, top: number) {
  el.getBoundingClientRect = () => ({ left, top, x: left, y: top }) as DOMRect;
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

function Bar() {
  const barRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={barRef} data-testid="bar">
      <a href="/sets" data-active="">
        <span data-bracket="open">[</span> sets <span data-bracket="close">]</span>
      </a>
      <NavCursor barRef={barRef} onReady={() => {}} />
    </div>
  );
}

function setUp() {
  const view = render(<Bar />);
  const bar = view.getByTestId("bar");
  Object.defineProperty(bar, "clientTop", { value: 1 });
  Object.defineProperty(bar, "clientLeft", { value: 0 });
  stubBox(bar, 0, 100);
  const open = bar.querySelector('[data-bracket="open"]');
  const close = bar.querySelector('[data-bracket="close"]');
  if (!open || !close) throw new Error("no brackets");
  stubBox(open, 40, 120);
  stubBox(close, 90, 120);
  return { ...view, bar };
}

const cursorGlyphs = (bar: HTMLElement) => bar.querySelectorAll('[aria-hidden="true"] > span');

describe("NavCursor", () => {
  it("places the brackets from inside the bar's border", async () => {
    const { bar } = setUp();
    // Measure again now the boxes are stubbed: a tab change does that.
    await act(async () => {
      bar.querySelector("a")?.setAttribute("data-active", "");
    });
    const [open] = cursorGlyphs(bar);
    expect((open as HTMLElement | undefined)?.style.transform).toBe("translate(40px, 19px)");
  });

  it("hides when no tab is active (a 404)", async () => {
    const { bar } = setUp();
    await act(async () => {
      bar.querySelector("a")?.setAttribute("data-active", "");
    });
    expect(cursorGlyphs(bar)).toHaveLength(2);
    await act(async () => {
      bar.querySelector("a")?.removeAttribute("data-active");
    });
    expect(cursorGlyphs(bar)).toHaveLength(0);
  });
});
