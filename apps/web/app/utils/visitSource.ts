// Where a visit came from: the `?ref=` tag on the link that brought it, and
// the host of the site that linked here. With neither it is a direct
// arrival. A row built from this stands alone:
// no id for the person or the device, and nothing is stored on the device.
// Shared by the browser, which reads it, and `routes/api/visit-source.ts`,
// which checks every field again before storing it.

export type VisitSource = {
  /** The `?ref=` tag, or null. */
  ref: string | null;
  /** The host of the page that linked here, or null. Never a path or query. */
  referrerHost: string | null;
  /** Which part of the site the visit landed on: a label, never the path. */
  landing: string;
};

const REF_TAG = /^[a-z0-9_-]{1,32}$/;
const HOST = /^[a-z0-9.-]{1,100}$/;
const SET_ID = /^[a-z0-9-]{1,100}$/;

/** The sections a landing label can name; any other path is `other`. */
const SECTIONS = ["sets", "djs", "events", "tickets"];

const OWN_HOSTS = ["formatglasgow.com", "www.formatglasgow.com"];

/**
 * Hosts a visitor passes through on the way back to the site, which say
 * nothing about where they came from: the payment page a buyer returns from.
 */
const PASS_THROUGH_HOSTS = ["checkout.stripe.com"];

/** A tag, lowercased: letters, digits, `-` and `_`, 1 to 32 characters. Else null. */
export function parseRefTag(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const tag = raw.toLowerCase();
  return REF_TAG.test(tag) ? tag : null;
}

/**
 * A referrer host worth storing: a bare host, lowercased and without a
 * trailing dot, that isn't the site's own or a pass-through one. Else null.
 * The server runs what the browser sent through this again.
 */
export function parseReferrerHost(
  raw: unknown,
  ownHosts: readonly string[] = OWN_HOSTS,
): string | null {
  if (typeof raw !== "string") return null;
  const host = raw.toLowerCase().replace(/\.$/, "");
  if (!HOST.test(host)) return null;
  if (ownHosts.includes(host) || PASS_THROUGH_HOSTS.includes(host)) return null;
  return host;
}

/** The host of `referrer` when it is another site's and worth storing. Else null. */
export function externalReferrerHost(referrer: string, ownHosts: readonly string[]): string | null {
  if (!referrer) return null;
  try {
    return parseReferrerHost(new URL(referrer).hostname, ownHosts);
  } catch {
    return null;
  }
}

/**
 * The label for a path: `home`, a section, `sets/<id>` for one set's page, or
 * `other`. Built from a short list, never copied from the path, because some
 * paths hold a secret: a ticket's page is `/tickets/<signed token>`.
 */
export function landingOf(pathname: string): string {
  const [section, id, ...rest] = pathname.split("/").filter(Boolean);
  if (section === undefined) return "home";
  if (!SECTIONS.includes(section)) return "other";
  if (section === "sets" && id !== undefined && rest.length === 0 && SET_ID.test(id)) {
    return `sets/${id}`;
  }
  return section;
}

/**
 * A direct arrival: no tag and no host. A typed address, a bookmark, a
 * printed QR code without a tag, and any app that hides where the link was
 * all look the same.
 */
export function isDirect(source: VisitSource): boolean {
  return source.ref === null && source.referrerHost === null;
}

/**
 * The visit source of a page load, or null when there is none to record: a
 * load that isn't a new arrival (a reload, the back button), or one with no
 * valid tag whose referrer isn't worth a row (a move inside the site, the
 * return from the payment page, something that isn't a web address). With no
 * valid tag and no referrer at all it is a direct arrival. A browser that
 * reports no navigation type is taken as arriving.
 */
export function readVisitSource(input: {
  href: string;
  referrer: string;
  navigationType: string | undefined;
  ownHosts: readonly string[];
}): VisitSource | null {
  if (input.navigationType !== undefined && input.navigationType !== "navigate") return null;
  const url = new URL(input.href);
  const ref = parseRefTag(url.searchParams.get("ref"));
  const referrerHost = externalReferrerHost(input.referrer, input.ownHosts);
  // A referrer that yields no host is not the same as no referrer: only the
  // second is a direct arrival.
  if (ref === null && referrerHost === null && input.referrer !== "") return null;
  return { ref, referrerHost, landing: landingOf(url.pathname) };
}

// Read once, when this module first loads in the browser: that is before
// React hydrates, so before the router tidies the address and before any
// effect drops `ref` from it. On the server there is no page load to read.
// Reading it must never stop the page's code from loading, hence the catch.
function readFirstVisitSource(): VisitSource | null {
  if (typeof document === "undefined") return null;
  try {
    return readVisitSource({
      href: window.location.href,
      referrer: document.referrer,
      navigationType: (
        performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined
      )?.type,
      ownHosts: [...OWN_HOSTS, window.location.hostname],
    });
  } catch {
    return null;
  }
}

const firstVisitSource = readFirstVisitSource();

/** The visit source of the page load this code arrived with, or null. */
export function getFirstVisitSource(): VisitSource | null {
  return firstVisitSource;
}
