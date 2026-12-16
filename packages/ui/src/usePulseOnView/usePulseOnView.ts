import { useEffect, useRef, useState } from "react";

/**
 * Whether the element is in the viewport now. A call to action passes
 * `inView` as its pulse flag, so its two-cycle border-pulse runs afresh each
 * time it comes into view and is taken off when it leaves: the class going
 * back on restarts the animation. It never loops. Without
 * IntersectionObserver, it counts as in view.
 */
export function usePulseOnView<T extends Element>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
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
