import { prefersReducedMotion } from "@form-at/ui";
import { motion } from "@form-at/ui/tokens";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { startNavigation } from "~/utils/navOrigin";

// Attributes a second copy of the page must not carry, so no label, test
// locator or `#id` lookup ever finds the old page's copy instead of the new
// page.
const STRIPPED = ["id", "data-testid", "for"];

/**
 * The old page leaving on a tapped page change: as the navigation starts, a
 * copy of the old `<main>`'s content is laid over the same spot and fades out over
 * pageLeaveMs while the new page mounts and rises underneath. It never holds
 * the new page back. Not on a swipe (SwipeNavigator has its own snapshot),
 * not on the first load, and not with reduced motion. Like SwipeNavigator's
 * snapshot, the copy is aria-hidden and inert, so assistive tech and focus
 * see one page.
 */
export function PageLeave() {
  const router = useRouter();

  useEffect(
    () =>
      router.subscribe("onBeforeNavigate", (event) => {
        const origin = startNavigation();
        if (origin !== "tap" || !event.fromLocation || !event.pathChanged) return;
        if (prefersReducedMotion()) return;
        const main = document.querySelector("main");
        if (!main) return;

        const box = main.getBoundingClientRect();
        // A div with main's classes around a copy of its content: never a
        // second <main>, so `main` still finds one element.
        const copy = document.createElement("div");
        copy.className = main.className;
        for (const child of [...main.cloneNode(true).childNodes]) copy.appendChild(child);
        // A block pinned to the screen (the sets page's filters) stays out
        // of the copy: the page's own is still on screen, and two would show.
        for (const pinned of copy.querySelectorAll("[data-pinned]")) pinned.remove();
        for (const el of copy.querySelectorAll("*")) {
          for (const name of STRIPPED) el.removeAttribute(name);
        }
        copy.setAttribute("aria-hidden", "true");
        copy.inert = true;
        // Fixed at the old page's place on screen, so the new page scrolling
        // to the top doesn't move it.
        Object.assign(copy.style, {
          position: "fixed",
          top: `${box.top}px`,
          left: `${box.left}px`,
          width: `${box.width}px`,
          height: `${box.height}px`,
          margin: "0",
          overflow: "hidden",
          pointerEvents: "none",
          zIndex: "1",
        });
        document.body.appendChild(copy);
        const leave = copy.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: motion.pageLeaveMs,
          easing: "ease-in",
        });
        leave.onfinish = () => copy.remove();
        leave.oncancel = () => copy.remove();
      }),
    [router],
  );

  return null;
}
