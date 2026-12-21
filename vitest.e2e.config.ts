import { defineConfig } from "vitest/config";

// End-to-end tests: start the built server and render with a real browser.
// Run with "npm run test:e2e", which builds first.
export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["test/e2e/**/*.e2e.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 30_000,
    // Each test starts a server and a browser; one at a time keeps them stable
    fileParallelism: false,
  },
});
