import { withRef } from "@form-at/data/refTags";

export const SITE_HOSTS = ["formatglasgow.com", "www.formatglasgow.com"];

/**
 * The link a push opens, tagged `ref=push` when it leads to the site: a path
 * (`/sets/x`) or a full address on the site's host. A push with no address
 * opens the home page, so it gets the home page, tagged. An address elsewhere
 * and one that already has a tag are returned as they are.
 */
export function tagPushUrl(url: string | undefined): string {
  if (url === undefined) return withRef("/", "push");
  if (url.startsWith("/")) return url.startsWith("//") ? url : withRef(url, "push");
  try {
    return SITE_HOSTS.includes(new URL(url).hostname) ? withRef(url, "push") : url;
  } catch {
    // Malformed address: left as written.
    return url;
  }
}
