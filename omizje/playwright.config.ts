import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a running instance (dev server or Docker):
 *   E2E_BASE_URL=http://localhost:3000 npm run test:e2e
 * The instance must allow registration (ALLOW_REGISTRATION=true); each run creates a fresh organizer.
 */
export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e-results",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    locale: "sl-SI",
    timezoneId: "Europe/Ljubljana",
    trace: "off",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
});
