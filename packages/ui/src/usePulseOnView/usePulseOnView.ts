import { useCallback, useState } from "react";

/**
 * Whether the element is in the viewport now. A call to action passes
 * `inView` as its pulse flag, so its two-cycle border-pulse runs afresh each
 * time it comes into view and is taken off when it leaves: the class going
 * back on restarts the animation. It never loops.
 *
 * `ref` is a callback ref that observes from the moment the element mounts,
 * even when that's after its component did (a buy button that waits on the
 * sale), and stops when it unmounts. Without IntersectionObserver, the
 * element counts as in view.
 */
export function usePulseOnView<T extends Element>() {
  const [inView, setInView] = useState(false);

  // useCallback: React calls a ref again (cleanup, then attach) whenever its
  // identity changes, so a new function each render would recreate the
  // observer on every render.
  const ref = useCallback((el: T | null) => {
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) =>
      setInView(entry?.isIntersecting ?? false),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return { ref, inView };
}
