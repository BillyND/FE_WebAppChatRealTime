import { defineConfig } from "@playwright/test";

const port = Number(process.env.E2E_PORT) || 3008;

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.js",
  // The scenarios share one server and a handful of accounts, so they run one at a time.
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 8_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${port}`,
    // Use the installed Chrome instead of downloading a browser; set PW_CHANNEL="" for Playwright's own.
    channel: process.env.PW_CHANNEL ?? "chrome",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npx vite build && npx tsx tests/e2e/server.ts",
    url: `http://localhost:${port}/api/health`,
    timeout: 180_000,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
  },
});
