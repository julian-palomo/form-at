// The two decisions `capture-readme-screenshots.ts` makes, kept apart from the
// browser so they can be tested.

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
// Peaks and the newer sets' artwork are public files here; without them the
// player has no waveform and most sets no artwork.
const PUBLIC_CDN = "cdn.formatglasgow.com";

/**
 * Whether a page under capture may make this request: the dev servers, the
 * public CDN, and `data:`/`blob:` addresses that never leave the browser.
 * Everything else is blocked, the Cloudflare Web Analytics beacon above all,
 * so a capture never counts as a visit to the real site.
 */
export function isAllowedRequest(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol === "data:" || parsed.protocol === "blob:") return true;
  if (LOCAL_HOSTS.has(parsed.hostname)) return parsed.protocol === "http:";
  return parsed.hostname === PUBLIC_CDN && parsed.protocol === "https:";
}

/**
 * Whether a page's visible text carries the `sample data` marker. The admin
 * shows it only when it has no Cloudflare env, so without it the page could
 * hold real buyers and figures, which must never reach a public README.
 */
export function showsSampleData(visibleText: string): boolean {
  return /sample\s+data/i.test(visibleText);
}
