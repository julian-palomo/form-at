import { useEffect } from "react";
import { isDevModeActive } from "~/utils/devMode";
import { getFirstVisitSource } from "~/utils/visitSource";

// One per page load, not per mount: the source belongs to the load.
let sent = false;

/**
 * Tells the server where this page load came from, once, when it came from
 * outside: a `?ref=` tag or another site's link (utils/visitSource.ts reads
 * both as the page's code loads). Lives once in the root's body, next to
 * AppLaunchTracker. Moving around inside the app sends nothing more.
 */
export function VisitSourceTracker() {
  useEffect(() => {
    if (sent) return;
    sent = true;
    const source = getFirstVisitSource();
    if (!source || isDevModeActive()) return;
    navigator.sendBeacon(
      "/api/visit-source",
      new Blob([JSON.stringify(source)], { type: "application/json" }),
    );
  }, []);

  return null;
}
