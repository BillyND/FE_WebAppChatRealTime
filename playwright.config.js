import { defineConfig } from "@playwright/test";

// Two builds side by side: the built-in form (most scenarios) and sign-in through a fake Clerk.
const PASSWORD_PORT = 3008;
const CLERK_PORT = 3009;
const FAKE_KEY = `pk_test_${Buffer.from("fake.clerk.accounts.dev$").toString("base64")}`;

const server = (port, dist, env) => ({
  command: `npx vite build --outDir ${dist} && npx tsx tests/e2e/server.ts`,
  env: { ...env, E2E_PORT: String(port), E2E_DIST: dist },
  url: `http://localhost:${port}/api/health`,
  timeout: 180_000,
  reuseExistingServer: false,
  gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
});

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.js",
  // The scenarios share one server and a handful of accounts, so they run one at a time.
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 8_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PASSWORD_PORT}`,
    // Use the installed Chrome instead of downloading a browser; set PW_CHANNEL="" for Playwright's own.
    channel: process.env.PW_CHANNEL ?? "chrome",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: [
    server(PASSWORD_PORT, "dist", { VITE_AUTH_PROVIDER: "password" }),
    server(CLERK_PORT, "dist-clerk", { VITE_AUTH_PROVIDER: "clerk", VITE_CLERK_PUBLISHABLE_KEY: FAKE_KEY }),
  ],
});
