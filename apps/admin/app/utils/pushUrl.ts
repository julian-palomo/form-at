import { withRef } from "@form-at/data/refTags";

const SITE_HOSTS = ["formatglasgow.com", "www.formatglasgow.com"];

/**
 * The link a push opens, tagged `ref=push` when it leads to the site: a path
 * (`/sets/x`) or a full address on the site's host. An address elsewhere, one
 * that already has a tag, and no address are returned as they are.
 */
export function tagPushUrl(url: string | undefined): string | undefined {
  if (url === undefined) return undefined;
  if (url.startsWith("/")) return url.startsWith("//") ? url : withRef(url, "push");
  try {
    return SITE_HOSTS.includes(new URL(url).hostname) ? withRef(url, "push") : url;
  } catch {
    // Not an address: validate refuses it; leave it as written.
    return url;
  }
}
