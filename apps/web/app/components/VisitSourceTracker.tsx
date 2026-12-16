import { useEffect } from "react";
import { isDevModeActive } from "~/utils/devMode";
import { isStandalone } from "~/utils/installCapability";
import { getFirstVisitSource, isDirect } from "~/utils/visitSource";

// One per page load, not per mount: the source belongs to the load.
let sent = false;

/**
 * Tells the server where this page load came from, once, when it is a new
 * arrival: a `?ref=` tag, another site's link, or neither, which is a direct
 * arrival (utils/visitSource.ts reads them as the page's code loads). Lives
 * once in the root's body, next to AppLaunchTracker. Moving around inside the
 * app sends nothing more.
 *
 * A direct arrival in the installed app sends nothing: opening the app is
 * AppLaunchTracker's `app_launch`, and it would bury the arrivals from a
 * typed address or a printed QR code. A tagged one is still sent.
 */
export function VisitSourceTracker() {
  useEffect(() => {
    if (sent) return;
    sent = true;
    const source = getFirstVisitSource();
    if (!source || isDevModeActive()) return;
    if (isDirect(source) && isStandalone()) return;
    navigator.sendBeacon(
      "/api/visit-source",
      new Blob([JSON.stringify(source)], { type: "application/json" }),
    );
  }, []);

  return null;
}
