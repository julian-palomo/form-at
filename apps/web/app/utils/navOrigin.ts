// How the page now showing was reached, which decides its entrance:
// - "load": a page load (the server's HTML, hydrated). The first visit's
//   motion: the wordmark entrance and the 600ms fades.
// - "tap": a tap on a link or a card. The old page leaves (PageLeave) and the
//   new one's blocks rise (riseBlocks).
// - "swipe": SwipeNavigator's slide, which keeps its own 220ms fade.
// Module-level, like useFirstLoad's: it lasts the page load. Read it once
// when a page mounts.
export type NavOrigin = "load" | "tap" | "swipe";

let origin: NavOrigin = "load";
let swipePending = false;

export function getNavOrigin(): NavOrigin {
  return origin;
}

/** SwipeNavigator, just before its navigate(): the next navigation is a swipe. */
export function markSwipe(): void {
  swipePending = true;
}

/** PageLeave, as each navigation starts: a swipe if one was marked, else a tap. */
export function startNavigation(): NavOrigin {
  origin = swipePending ? "swipe" : "tap";
  swipePending = false;
  return origin;
}
