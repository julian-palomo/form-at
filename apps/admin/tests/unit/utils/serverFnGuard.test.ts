// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// A server function's URL doesn't say which function it is, so server.ts
// can't keep a door-only person away from one by its path: each function has
// to refuse that caller itself. This reads the source so a new server
// function is refused by default: its handler starts with `assertAdminRole`,
// or its name is on the list below with its reason. The route files under
// `routes/api` get the same look: each one that verifies an identity checks
// that it is an admin's, or is on its own list.

const APP_DIR = join(__dirname, "../../../app");

/** Server functions a door-only person may call, and why. */
const DOOR_MAY_CALL: Record<string, string> = {
  fetchDoorPageData: "the door's loader; drops every email for a door-only caller",
  searchDoorEmails: "the door's search by email; answers with row keys, never an email",
  fetchViewer: "tells the nav which role the caller has",
};

/** Endpoints a door-only person may call, and why. */
const DOOR_MAY_REQUEST: Record<string, string> = {
  "routes/api/tickets/check-in.ts": "checking a ticket in is the door's job",
  "routes/api/tickets/door-sales.ts": "counting a door sale is the door's job",
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".gen.ts") ? [path] : [];
  });
}

type ServerFn = { name: string; file: string; guarded: boolean };

/**
 * Every `createServerFn(...)` call in a source, with the name it is assigned
 * to and whether the first statement of its handler is the guard.
 */
function serverFnsIn(file: string, source: string): ServerFn[] {
  const pieces = source.split(/\bcreateServerFn\s*\(/);
  return pieces.slice(1).map((body, i) => {
    const name = /const\s+(\w+)\s*=\s*$/.exec(pieces[i] ?? "")?.[1] ?? "(unnamed)";
    const arrow = body.indexOf("=>");
    const guarded =
      arrow !== -1 && /^=>\s*\{\s*assertAdminRole\(context\);/.test(body.slice(arrow));
    return { name, file, guarded };
  });
}

function count(source: string, pattern: RegExp): number {
  return source.match(pattern)?.length ?? 0;
}

describe("serverFnsIn", () => {
  it("tells a guarded handler from one that only mentions the guard", () => {
    const source = `
      export const a = createServerFn({ method: "GET" }).handler(
        async ({ context }): Promise<number> => {
          assertAdminRole(context);
          return 1;
        },
      );
      export const b = createServerFn({ method: "GET" }).handler(async ({ context }) => {
        const x = 1;
        assertAdminRole(context);
        return x;
      });
      // assertAdminRole(context);
      export const c = createServerFn().handler(async () => 2);
    `;
    expect(serverFnsIn("x.ts", source)).toEqual([
      { name: "a", file: "x.ts", guarded: true },
      { name: "b", file: "x.ts", guarded: false },
      { name: "c", file: "x.ts", guarded: false },
    ]);
  });
});

describe("server functions and the door-only role", () => {
  const fns = sourceFiles(APP_DIR).flatMap((path) =>
    serverFnsIn(relative(APP_DIR, path), readFileSync(path, "utf8")),
  );

  it("finds the server functions it is meant to guard", () => {
    expect(fns.map((fn) => fn.name)).toContain("fetchSalesPageData");
    expect(fns.length).toBeGreaterThanOrEqual(10);
  });

  it.each(fns.filter((fn) => !(fn.name in DOOR_MAY_CALL)).map((fn) => [fn.name, fn] as const))(
    "%s starts by refusing a door-only caller",
    (_name, fn) => {
      expect(fn.guarded, `${fn.file}: ${fn.name}`).toBe(true);
    },
  );

  it("lists only server functions that exist", () => {
    for (const name of Object.keys(DOOR_MAY_CALL)) {
      expect(fns.map((fn) => fn.name)).toContain(name);
    }
  });

  // The shared package's server functions reach admin's bundle too, and
  // can't call `assertAdminRole` (packages don't import apps). The one that
  // exists, `fetchSetStats`, returns the per-set play counts the public site
  // shows to everyone. A second one fails here so it gets the same look.
  it("knows every server function the shared package defines", () => {
    const dataDir = join(APP_DIR, "../../../packages/data/src");
    const defining = sourceFiles(dataDir)
      .filter((path) => /=\s*createServerFn\(/.test(readFileSync(path, "utf8")))
      .map((path) => relative(dataDir, path));
    expect(defining).toEqual(["set-stats.ts"]);
  });
});

describe("endpoints and the door-only role", () => {
  const routes = sourceFiles(join(APP_DIR, "routes/api")).map((path) => ({
    file: relative(APP_DIR, path),
    source: readFileSync(path, "utf8"),
  }));

  it("finds the endpoints it is meant to check", () => {
    expect(routes.map((r) => r.file)).toContain("routes/api/send-push.ts");
    expect(routes.map((r) => r.file)).toContain("routes/api/sets/restore.ts");
  });

  // Each place an endpoint learns who is asking is followed by a check that
  // the answer is an admin. Counting the two keeps a handler added to an
  // existing file from going without.
  it.each(
    routes.filter((r) => !(r.file in DOOR_MAY_REQUEST)).map((r) => [r.file, r.source] as const),
  )("%s checks for an admin wherever it verifies an identity", (_file, source) => {
    const identified =
      count(source, /\bawait verifyAccessJwt\(/g) +
      count(source, /\bawait identifyAccessRequest\(/g) +
      count(source, /\bawait readDoorOrders\(/g);
    expect(identified).toBeGreaterThan(0);
    expect(count(source, /!== "admin"/g)).toBe(identified);
  });

  it("lists only endpoints that exist", () => {
    for (const file of Object.keys(DOOR_MAY_REQUEST)) {
      expect(routes.map((r) => r.file)).toContain(file);
    }
  });
});
