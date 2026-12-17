// README screenshot capture.
//
// Writes eight phone-sized PNGs into `docs/screenshots/` at the repo root,
// the gallery the root `README.md` shows: four of the public site, four of
// the admin. Separate from `capture-screenshots.ts`, whose two PNGs are the
// PWA manifest's install-prompt images; never write into `public/screenshots/`
// from here.
//
// Both apps run under `vite dev`, each in its own process (apps never import
// each other; admin is started, not imported). Outside Cloudflare the admin
// has no D1 and shows its sample data, which is the only data allowed in a
// public README: each admin capture stops unless the page shows the
// `sample data` marker (`showsSampleData`). Requests leave the machine only
// for the public CDN (`isAllowedRequest`), so a capture is never counted as a
// visit by the site's analytics.
//
// Usage: `pnpm readme-screenshots` from `apps/web/`. Needs Playwright's
// Chromium once: `pnpm exec playwright install chromium`.

import { type ChildProcess, spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { type Browser, type Page, chromium } from "@playwright/test";
import { isAllowedRequest, showsSampleData } from "./readmeScreenshots";

// Clear of the dev servers (5173/5174), the previews (4173/4174) and the e2e
// ranges (4200-5199), so a capture never reaches a server someone else runs.
// Not 4190: browsers and Node's `fetch` refuse it ("bad port", the Fetch
// standard's blocked list).
const WEB_PORT = 4180;
const ADMIN_PORT = 4181;
const WEB = `http://localhost:${WEB_PORT}`;
const ADMIN = `http://localhost:${ADMIN_PORT}`;
const SERVER_READY_TIMEOUT_MS = 120_000;
const SETTLE_MS = 1500;

// A set with committed artwork in `public/images/sets/`, as the manifest
// capture uses, so the player looks the same with or without a build.
const NOW_PLAYING_ID = "set-002-julz-lever";
const NOW_PLAYING_AT_S = 1800;
// A made-up ticket: the token doesn't verify, and `/tickets` draws it from
// the device's store without checking it.
const SAMPLE_TICKET = {
  token: "00000000-0000-4000-8000-000000000001.sample",
  eventId: "format-004",
  tierName: "general",
  name: "Sample Name",
  seq: 0,
  quantity: 1,
};

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, "..");
const adminRoot = resolve(webRoot, "..", "admin");
const outDir = resolve(webRoot, "..", "..", "docs", "screenshots");

type Seed = { nowPlaying?: boolean; ticket?: boolean };
type Shot = {
  file: string;
  url: string;
  seed?: Seed;
  /** The admin's pages: stop unless the `sample data` marker shows. */
  sampleOnly?: boolean;
  act?: (page: Page) => Promise<void>;
};

const SHOTS: Shot[] = [
  { file: "web-home.png", url: `${WEB}/` },
  {
    file: "web-sets.png",
    url: `${WEB}/sets`,
    // The filter bar's toggle, not the bottom nav's `djs` link.
    act: async (page) => {
      await page.locator("[data-pinned]").getByRole("button", { name: /^djs/i }).click();
    },
  },
  {
    file: "web-player.png",
    url: `${WEB}/sets`,
    seed: { nowPlaying: true },
    act: async (page) => {
      await page.getByRole("button", { name: "Open now playing" }).click();
    },
  },
  { file: "web-ticket.png", url: `${WEB}/tickets`, seed: { ticket: true } },
  { file: "admin-overview.png", url: `${ADMIN}/dashboard`, sampleOnly: true },
  { file: "admin-music.png", url: `${ADMIN}/sets`, sampleOnly: true },
  { file: "admin-nights.png", url: `${ADMIN}/tickets`, sampleOnly: true },
  { file: "admin-door.png", url: `${ADMIN}/door`, sampleOnly: true },
];

function startServer(cwd: string, port: number): ChildProcess {
  // `detached` gives the server its own process group, so `stopServer` ends
  // Vite too and not only the `pnpm` wrapper; otherwise the next run fails on
  // `--strictPort`.
  return spawn("pnpm", ["exec", "vite", "dev", "--port", String(port), "--strictPort"], {
    cwd,
    stdio: "inherit",
    detached: true,
  });
}

function stopServer(proc: ChildProcess) {
  if (proc.pid === undefined) return;
  try {
    process.kill(-proc.pid, "SIGTERM");
  } catch {
    // Already gone: nothing to stop.
  }
}

async function waitForServer(url: string) {
  const deadline = Date.now() + SERVER_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Not up yet: keep polling.
    }
    await wait(500);
  }
  throw new Error(`${url} did not answer within ${SERVER_READY_TIMEOUT_MS}ms`);
}

async function capture(browser: Browser, shot: Shot) {
  // Options: https://playwright.dev/docs/api/class-browser#browser-new-context
  const ctx = await browser.newContext({
    viewport: { width: 375, height: 812 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  try {
    await ctx.route("**/*", (route) =>
      isAllowedRequest(route.request().url()) ? route.continue() : route.abort(),
    );
    if (shot.seed) {
      // The persisted shape `app/store/index.ts` reads: `{ state, version }`.
      const state = {
        nowPlayingId: shot.seed.nowPlaying ? NOW_PLAYING_ID : null,
        positions: shot.seed.nowPlaying ? { [NOW_PLAYING_ID]: NOW_PLAYING_AT_S } : {},
        peaksCache: {},
        durations: {},
        tickets: shot.seed.ticket
          ? { [SAMPLE_TICKET.token]: { ...SAMPLE_TICKET, storedAt: Date.now() } }
          : {},
      };
      await ctx.addInitScript(
        (value) => {
          window.localStorage.setItem("format-player", value);
        },
        JSON.stringify({ state, version: 0 }),
      );
    }
    const page = await ctx.newPage();
    await page.goto(shot.url, { waitUntil: "networkidle" });
    await shot.act?.(page);
    await wait(SETTLE_MS);
    if (shot.sampleOnly && !showsSampleData(await page.locator("body").innerText())) {
      throw new Error(`${shot.url} doesn't show "sample data"; refusing to capture real data`);
    }
    await page.screenshot({ path: resolve(outDir, shot.file) });
    console.log(`✓ ${shot.file}`);
  } finally {
    await ctx.close();
  }
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const web = startServer(webRoot, WEB_PORT);
  const admin = startServer(adminRoot, ADMIN_PORT);
  try {
    await Promise.all([waitForServer(WEB), waitForServer(`${ADMIN}/dashboard`)]);
    const browser = await chromium.launch();
    try {
      for (const shot of SHOTS) await capture(browser, shot);
    } finally {
      await browser.close();
    }
    console.log(`\n✓ Saved to ${outDir}`);
  } finally {
    stopServer(web);
    stopServer(admin);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
