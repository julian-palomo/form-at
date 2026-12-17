import { BracketCursor } from "@form-at/ui";
import { type RefObject, useEffect, useState } from "react";

type Point = { x: number; y: number };
type Place = { open: Point; close: Point };

// The bottom nav's cursor: the active tab's `[ ]`, gliding to the tapped tab
// instead of jumping. The active tab keeps its own BracketLabel laid out, so
// the bar never shifts; this reads where those brackets sit, relative to the
// bar, and draws a BracketCursor there. It reports `ready` once it has
// placed itself, and the inline brackets are hidden from then on. Until then
// (the server's HTML, before hydration) the inline brackets are the ones
// seen. Measured again when another tab becomes active, when the fonts
// arrive and when the bar resizes.
export function NavCursor({
  barRef,
  onReady,
}: {
  barRef: RefObject<HTMLElement | null>;
  onReady: () => void;
}) {
  const [place, setPlace] = useState<Place | null>(null);
  const [glide, setGlide] = useState(false);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const measure = () => {
      const open = bar.querySelector('[data-active] [data-bracket="open"]');
      const close = bar.querySelector('[data-active] [data-bracket="close"]');
      // No active tab (a 404): no cursor.
      if (!open || !close) {
        setPlace(null);
        setGlide(false);
        return;
      }
      const origin = bar.getBoundingClientRect();
      // From the bar's padding box, where the cursor's `top-0 left-0` sits:
      // the border box minus the bar's border (its border-t).
      const at = (el: Element) => {
        const box = el.getBoundingClientRect();
        return {
          x: box.left - origin.left - bar.clientLeft,
          y: box.top - origin.top - bar.clientTop,
        };
      };
      setPlace({ open: at(open), close: at(close) });
    };
    measure();
    void document.fonts?.ready.then(measure);
    const resized = new ResizeObserver(measure);
    resized.observe(bar);
    // A tap moves `data-active` and the BracketLabel to another tab.
    const retabbed = new MutationObserver(measure);
    retabbed.observe(bar, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-active"],
    });
    return () => {
      resized.disconnect();
      retabbed.disconnect();
    };
  }, [barRef]);

  // The first placement appears where it is; every later one glides.
  useEffect(() => {
    if (!place) return;
    onReady();
    const id = requestAnimationFrame(() => setGlide(true));
    return () => cancelAnimationFrame(id);
  }, [place, onReady]);

  if (!place) return null;
  return (
    <BracketCursor
      open={place.open}
      close={place.close}
      glide={glide}
      className="font-display text-lg lowercase"
    />
  );
}
