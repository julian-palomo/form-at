import {
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
  useCallback,
  useRef,
  useState,
} from "react";
import { prefersReducedMotion } from "../reducedMotion";
import { motion } from "../tokens";

// A pointer that travels further than this while held is a drag or a swipe,
// not a press: the strip's swipe uses `touch-action: pan-y`, which fires no
// pointercancel, so the distance is what ends the press.
const DRAG_PX = 10;
const INTERACTIVE = "button, a, [role='button']";

/**
 * Press feedback for touch and mouse alike. `data-pressed` is on the element
 * from pointerdown (or Space / Enter down) until release, a pointer leaving,
 * a drag or the focus leaving; it's what the tests read and what the bracket close-in keys off.
 * The scale itself runs on the Web Animations API, on `transform` only:
 * `scale` over pressInMs while held, back over pressOutMs with
 * pressOutEasing's overshoot. That leaves the element's own `transition-*`
 * classes and `hover:scale-*` (the separate `scale` property) untouched. It
 * doesn't run with reduced motion, nor with `scale` null (the bracket
 * buttons, whose feedback is their brackets). Don't use on an element with a
 * `transform` of its own: the animation replaces it while it runs.
 *
 * A pointerdown on a button or link inside the element (a card's ▶, share,
 * save) presses that control, never the element around it.
 */
export function usePress<T extends HTMLElement>(scale: number | null, forwardedRef?: Ref<T>) {
  const [pressed, setPressed] = useState(false);
  const el = useRef<T | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const held = useRef<Animation | null>(null);

  // Passes the caller's ref on, and its cleanup back to React when it's a
  // callback ref that returns one (usePulseOnView's observer). useCallback:
  // React calls a ref again (cleanup, then attach) whenever its identity
  // changes, so a new function each render would recreate that observer.
  const ref = useCallback(
    (node: T | null) => {
      el.current = node;
      if (typeof forwardedRef === "function") return forwardedRef(node);
      if (forwardedRef) forwardedRef.current = node;
    },
    [forwardedRef],
  );

  const begin = () => {
    setPressed(true);
    const node = el.current;
    if (scale === null || !node || prefersReducedMotion() || typeof node.animate !== "function") {
      return;
    }
    held.current?.cancel();
    held.current = node.animate([{ transform: "none" }, { transform: `scale(${scale})` }], {
      duration: motion.pressInMs,
      easing: "ease-out",
      fill: "forwards",
    });
  };

  const end = () => {
    start.current = null;
    if (!pressed) return;
    setPressed(false);
    const node = el.current;
    const hold = held.current;
    held.current = null;
    if (!node || !hold) return;
    // Spring back from wherever the press got to, not from the full scale.
    const from = getComputedStyle(node).transform;
    hold.cancel();
    node.animate(
      [{ transform: from === "none" ? `scale(${scale})` : from }, { transform: "none" }],
      {
        duration: motion.pressOutMs,
        easing: motion.pressOutEasing,
      },
    );
  };

  const props = {
    "data-pressed": pressed || undefined,
    onPointerDown: (e: PointerEvent<T>) => {
      if (e.button !== 0) return;
      if ((e.target as Element).closest(INTERACTIVE) !== e.currentTarget) return;
      start.current = { x: e.clientX, y: e.clientY };
      begin();
    },
    onPointerUp: end,
    onPointerCancel: end,
    onPointerLeave: end,
    onPointerMove: (e: PointerEvent<T>) => {
      const from = start.current;
      if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > DRAG_PX) end();
    },
    onKeyDown: (e: KeyboardEvent<T>) => {
      if ((e.key === " " || e.key === "Enter") && e.target === e.currentTarget && !e.repeat) {
        begin();
      }
    },
    onKeyUp: (e: KeyboardEvent<T>) => {
      if (e.key === " " || e.key === "Enter") end();
    },
    // A press whose keyup never comes back here: Enter opened a dialog that
    // took the focus.
    onBlur: end,
  };

  return { ref, pressed, props };
}
