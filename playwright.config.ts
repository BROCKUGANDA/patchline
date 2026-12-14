import { defineConfig, devices } from "@playwright/test";

/**
 * Browser E2E (T-076/T-079). Requires the API (:3001) and web (:3100) dev
 * servers (or set PLAYWRIGHT_BASE_URL). API runs on embedded PGlite; the
 * suite registers a fresh tenant per run via the UI.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3100",
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
