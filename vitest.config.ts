import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/server/**/*.test.ts"],
    globalSetup: "tests/server/global-setup.ts",
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Files run one after another: each starts real server processes.
    fileParallelism: false,
  },
});
