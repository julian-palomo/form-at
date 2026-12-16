import { describe, expect, it } from "vitest";
import {
  assertAdminRole,
  doorGate,
  isDoorPath,
  parseAdminEmails,
  roleFor,
  roleForRequest,
  roleOfContext,
} from "~/utils/accessRole";

describe("parseAdminEmails", () => {
  it("splits on commas and whitespace, trims and lowercases", () => {
    expect(parseAdminEmails(" Ada@Example.com,\ncallum@example.com  isla@example.com ")).toEqual([
      "ada@example.com",
      "callum@example.com",
      "isla@example.com",
    ]);
  });

  it("is empty for a missing or blank setting", () => {
    expect(parseAdminEmails(undefined)).toEqual([]);
    expect(parseAdminEmails("  , ")).toEqual([]);
  });
});

describe("roleFor", () => {
  it("is admin for an email on the list, whatever its case", () => {
    expect(roleFor("ADA@example.com", "ada@example.com,callum@example.com")).toBe("admin");
  });

  it("is door for anyone else Access let in", () => {
    expect(roleFor("friend@example.com", "ada@example.com")).toBe("door");
  });

  it("is door for everyone when the list is missing or empty", () => {
    expect(roleFor("ada@example.com", undefined)).toBe("door");
    expect(roleFor("ada@example.com", "")).toBe("door");
  });

  it("doesn't match an email that only contains a listed one", () => {
    expect(roleFor("xada@example.com", "ada@example.com")).toBe("door");
    expect(roleFor("ada@example.com.evil.test", "ada@example.com")).toBe("door");
  });
});

describe("isDoorPath", () => {
  it.each([
    "/door",
    "/door/",
    "/api/tickets/check-in",
    "/api/tickets/door-sales",
    "/_serverFn/abc",
    "/_serverFn/a1B2-_x9",
  ])("allows %s", (path) => {
    expect(isDoorPath(path)).toBe(true);
  });

  it.each([
    "/",
    "/dashboard",
    "/tickets",
    "/sets",
    "/notifications",
    "/links",
    "/people",
    "/api/tickets/door-csv",
    "/api/tickets/door-price",
    "/api/send-push",
    "/doors",
    "/door/extra",
    "/_serverFn",
    "/_serverFn/",
    "/_serverFn/abc/",
    "/_serverFn/abc/def",
    "/_serverFn/.%00./api/send-push",
    "/_serverFn/..%2Fapi%2Fsend-push",
    "/_serverFn/abc%2F..%2F..%2Fdashboard",
    "/_serverFn/abc;x",
    "/door%2F..%2Fdashboard",
    "/%64oor",
  ])("refuses %s", (path) => {
    expect(isDoorPath(path)).toBe(false);
  });
});

describe("roleForRequest", () => {
  const env = { ADMIN_EMAILS: "ada@example.com" };
  const HOST = "admin.formatglasgow.com";

  it("is the role of the identity Access verified", () => {
    expect(roleForRequest({ email: "ada@example.com" }, env, HOST)).toBe("admin");
    expect(roleForRequest({ email: "friend@example.com" }, env, HOST)).toBe("door");
  });

  it("is door on the real host when no identity verified", () => {
    expect(roleForRequest(null, env, HOST)).toBe("door");
  });

  it("is no role on localhost when no identity verified", () => {
    expect(roleForRequest(null, env, "localhost")).toBeNull();
    expect(roleForRequest(null, env, "127.0.0.1")).toBeNull();
  });

  it("is no role outside Cloudflare, where there is no env at all", () => {
    expect(roleForRequest(null, undefined, HOST)).toBeNull();
  });
});

describe("doorGate", () => {
  it("lets an admin and a request with no role through everywhere", () => {
    expect(doorGate("admin", "/dashboard")).toBeNull();
    expect(doorGate(null, "/dashboard")).toBeNull();
  });

  it("lets a door-only person reach the door", () => {
    expect(doorGate("door", "/door")).toBeNull();
    expect(doorGate("door", "/api/tickets/check-in")).toBeNull();
  });

  // The links page holds nothing private, but it is the collective's tool:
  // a door-only person gets the same 404 as for any other section.
  it("answers a door-only person 404 for the links page", () => {
    expect(doorGate("door", "/links")?.status).toBe(404);
    expect(doorGate("door", "/links", "https://admin.formatglasgow.com/links")?.status).toBe(404);
    expect(doorGate("admin", "/links")).toBeNull();
  });

  it("answers a door-only person 404 for the people page", () => {
    expect(doorGate("door", "/people")?.status).toBe(404);
    expect(doorGate("admin", "/people")).toBeNull();
  });

  it("sends a door-only person from the root to the door", () => {
    const res = doorGate("door", "/");
    expect(res?.status).toBe(302);
    expect(res?.headers.get("Location")).toBe("/door");
  });

  // URL parsing turns a backslash into a slash; the router escapes it
  // instead, so the two would read different paths from the same request.
  it("answers a door-only person 404 when the raw URL has a backslash", () => {
    const raw = "https://admin.formatglasgow.com/_serverFn\\x/../dashboard";
    expect(new URL(raw).pathname).toBe("/_serverFn/dashboard");
    expect(doorGate("door", "/_serverFn/dashboard", raw)?.status).toBe(404);
    expect(doorGate("door", "/door/", "https://admin.formatglasgow.com/door\\x/..")?.status).toBe(
      404,
    );
    expect(doorGate("admin", "/_serverFn/dashboard", raw)).toBeNull();
  });

  it("answers a plain 404 to a door-only person anywhere else", async () => {
    const res = doorGate("door", "/dashboard");
    expect(res?.status).toBe(404);
    expect(await res?.text()).toBe("");
  });
});

describe("assertAdminRole", () => {
  it("throws for a door-only caller", () => {
    expect(() => assertAdminRole({ cloudflare: { role: "door" } })).toThrow();
  });

  it("passes an admin, and a context with no role", () => {
    expect(() => assertAdminRole({ cloudflare: { role: "admin" } })).not.toThrow();
    expect(() => assertAdminRole({ cloudflare: {} })).not.toThrow();
    expect(() => assertAdminRole(undefined)).not.toThrow();
  });

  it("reads the role the server put on the context", () => {
    expect(roleOfContext({ cloudflare: { role: "door" } })).toBe("door");
    expect(roleOfContext({})).toBeNull();
  });
});
