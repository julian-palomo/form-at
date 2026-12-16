import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import server from "~/server";
import { verifyAccessJwt } from "~/utils/verifyAccessJwt";

vi.mock("~/utils/verifyAccessJwt", async (importOriginal) => ({
  ...(await importOriginal<typeof import("~/utils/verifyAccessJwt")>()),
  verifyAccessJwt: vi.fn(),
}));

// Only the guard's rejection path is testable here: it short-circuits before
// createStartHandler ever runs. The allowed-host pass-through hits the same
// harness gap as sw.ts — createStartHandler resolves a virtual module
// (`#tanstack-router-entry`) that only exists under the tanstackStart Vite
// plugin, not plain vitest+jsdom (confirmed: it throws
// ERR_PACKAGE_IMPORT_NOT_DEFINED outside that plugin). See docs/PWA_PROGRESS.md's
// admin section for the manual verification step covering that path.
describe("server.fetch host guard", () => {
  it("404s a request to the Cloudflare Pages default domain without invoking the SSR handler", async () => {
    const res = await server.fetch(
      new Request("https://form-at-admin.pages.dev/dashboard"),
      undefined,
    );
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
  });

  it("404s a per-deployment preview URL", async () => {
    const res = await server.fetch(
      new Request("https://cd9a05fe.form-at-admin.pages.dev/dashboard"),
      undefined,
    );
    expect(res.status).toBe(404);
  });
});

// Every URL the app serves, read from the route files so a route added later
// is covered without editing this test: `index.tsx` is `/`, `__root.tsx` is
// not a URL.
const ROUTES_DIR = join(__dirname, "../../app/routes");

function routePaths(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return routePaths(join(dir, entry.name), `${prefix}/${entry.name}`);
    const name = entry.name.replace(/\.tsx?$/, "");
    if (name.startsWith("__")) return [];
    return [name === "index" ? prefix || "/" : `${prefix}/${name}`];
  });
}

const DOOR_MAY_REACH = ["/door", "/api/tickets/check-in", "/api/tickets/door-sales"];

describe("server.fetch for a door-only identity", () => {
  const env = {
    CF_ACCESS_TEAM_DOMAIN: "https://team.cloudflareaccess.com",
    CF_ACCESS_AUD: "test-aud",
    ADMIN_EMAILS: "admin@example.com",
  };

  function request(path: string): Request {
    return new Request(`https://admin.formatglasgow.com${path}`, {
      headers: { "Cf-Access-Jwt-Assertion": "a-token" },
    });
  }

  // The cast stands in for the bindings this path never reads (DB, ASSETS).
  const fetchAs = (path: string) =>
    server.fetch(request(path), env as unknown as Parameters<typeof server.fetch>[1]);

  beforeEach(() => {
    vi.mocked(verifyAccessJwt).mockReset();
    vi.mocked(verifyAccessJwt).mockResolvedValue({ email: "friend@example.com" });
  });

  it("knows the routes it is checking", () => {
    const paths = routePaths(ROUTES_DIR);
    for (const path of ["/", "/dashboard", "/tickets", "/api/send-push", "/api/sets/restore"]) {
      expect(paths).toContain(path);
    }
    for (const path of DOOR_MAY_REACH) expect(paths).toContain(path);
  });

  it.each(routePaths(ROUTES_DIR).filter((p) => p !== "/" && !DOOR_MAY_REACH.includes(p)))(
    "answers a plain 404 on %s without invoking the SSR handler",
    async (path) => {
      const res = await fetchAs(path);
      expect(res.status).toBe(404);
      expect(await res.text()).toBe("");
    },
  );

  it("sends the root to the door", async () => {
    const res = await fetchAs("/");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/door");
  });

  it("treats everyone as door-only when the admin list is missing", async () => {
    vi.mocked(verifyAccessJwt).mockResolvedValue({ email: "admin@example.com" });
    const res = await server.fetch(request("/dashboard"), {
      ...env,
      ADMIN_EMAILS: undefined,
    } as unknown as Parameters<typeof server.fetch>[1]);
    expect(res.status).toBe(404);
  });

  it("treats a request whose identity doesn't verify as door-only", async () => {
    vi.mocked(verifyAccessJwt).mockResolvedValue(null);
    expect((await fetchAs("/dashboard")).status).toBe(404);
    const noToken = await server.fetch(
      new Request("https://admin.formatglasgow.com/api/send-push", { method: "POST" }),
      env as unknown as Parameters<typeof server.fetch>[1],
    );
    expect(noToken.status).toBe(404);
  });

  // The router decodes and tidies a path after this check has read it, so a
  // path that only looks like a server function's must not pass.
  it.each([
    "/_serverFn/.%00./api/send-push",
    "/_serverFn/..%2Fapi%2Fsend-push",
    "/_serverFn/x/../../api/sets",
    "/_serverFn/abc/def",
    "/door/..%2Fdashboard",
  ])("answers a plain 404 on %s", async (path) => {
    const res = await fetchAs(path);
    expect(res.status).toBe(404);
  });

  it("still answers 404 for the wrong host before reading any identity", async () => {
    const res = await server.fetch(
      new Request("https://form-at-admin.pages.dev/door", {
        headers: { "Cf-Access-Jwt-Assertion": "a-token" },
      }),
      env as unknown as Parameters<typeof server.fetch>[1],
    );
    expect(res.status).toBe(404);
    expect(verifyAccessJwt).not.toHaveBeenCalled();
  });
});
