// Who may see what inside the admin. Cloudflare Access decides who gets in at
// all; this decides whether that person is one of the collective (`admin`) or
// someone working the door (`door`). The list names the admins, so an email
// added to the Access policy and to nothing else reaches the door only.

export type AccessRole = "admin" | "door";

export type RoleEnv = { ADMIN_EMAILS?: string };

/** The emails in `ADMIN_EMAILS`: separated by commas or whitespace, lowercased. */
export function parseAdminEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,]+/)
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email !== "");
}

/**
 * `admin` only for an email on the list. A missing or empty list makes
 * everyone `door`: a deployment without the setting shows less, never more.
 */
export function roleFor(email: string, adminEmails: string | undefined): AccessRole {
  return parseAdminEmails(adminEmails).includes(email.trim().toLowerCase()) ? "admin" : "door";
}

/**
 * `admin` or `door` for a verified identity. With none: `door` under a real
 * Cloudflare runtime on the public host, where Access gives every request a
 * token, so one that doesn't verify gets the least; no role (null) on
 * localhost and outside Cloudflare, where there is no token to read.
 */
export function roleForRequest(
  identity: { email: string } | null,
  env: RoleEnv | undefined,
  hostname: string,
): AccessRole | null {
  if (identity) return roleFor(identity.email, env?.ADMIN_EMAILS);
  if (env === undefined || hostname === "localhost" || hostname === "127.0.0.1") return null;
  return "door";
}

/** A server function's whole path: the prefix and one id, nothing after it. */
const SERVER_FN_PATH = /^\/_serverFn\/[A-Za-z0-9_-]+$/;

const DOOR_PATHS = new Set(["/door", "/api/tickets/check-in", "/api/tickets/door-sales"]);

/**
 * The paths a door-only person may request. Server functions pass here because
 * their path doesn't say which one is called: each one that isn't the door's
 * refuses a door-only caller itself, with `assertAdminRole`. A path with an
 * escape (`%`) never passes: the router decodes and tidies a path after this
 * has read it, so such a path can route somewhere other than where it appears
 * to point.
 */
export function isDoorPath(pathname: string): boolean {
  if (pathname.includes("%")) return false;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return DOOR_PATHS.has(path) || SERVER_FN_PATH.test(pathname);
}

/**
 * What `server.ts` answers before routing, or null to carry on. Only a
 * door-only person is ever stopped: the root sends them to the door, and any
 * other path outside `isDoorPath` is a plain 404, so the response doesn't say
 * the page exists. So is any request whose raw URL has a backslash: URL
 * parsing turns it into a slash and the router escapes it, so `pathname`
 * wouldn't be the path the router sees. A request with no role is not stopped
 * here: that is local dev and the e2e server only (see `roleForRequest`).
 */
export function doorGate(role: AccessRole | null, pathname: string, rawUrl = ""): Response | null {
  if (role !== "door") return null;
  if (rawUrl.includes("\\")) return new Response(null, { status: 404 });
  if (isDoorPath(pathname)) return null;
  if (pathname === "/") return new Response(null, { status: 302, headers: { Location: "/door" } });
  return new Response(null, { status: 404 });
}

type RoleContext = { cloudflare?: { role?: AccessRole | null } } | undefined;

/** The role `server.ts` put on the request context; null when it found none. */
export function roleOfContext(context: unknown): AccessRole | null {
  return (context as RoleContext)?.cloudflare?.role ?? null;
}

/**
 * Called first by every server function that isn't the door's. A door-only
 * caller is refused; a request with no role at all (local dev, the e2e
 * server) passes.
 */
export function assertAdminRole(context: unknown): void {
  if (roleOfContext(context) === "door") throw new Error("not found");
}
