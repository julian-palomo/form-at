import { defineConfig, devices } from "@playwright/test";
import { e2ePort } from "./tests/e2e/_port";

// The suite that plays a set and reads its listen from a real database. It has
// its own config because its dev server is another one
// (vite.listens-e2e.config.ts), and its own folder so the main suite's
// `testDir` never picks its tests up. 5200-5699: clear of the main suite
// (4200-4699) and of apps/admin's (4700-5199).
const PORT = e2ePort(5200, 500);
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e-listens",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // One database for the whole run: one test at a time.
  workers: 1,
  reporter: process.env.CI ? "github" : "list",

  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    video: "retain-on-failure",
  },

  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],

  webServer: {
    command: `pnpm exec vite dev --config vite.listens-e2e.config.ts --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
