import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    setupFiles: ["./test/setup.ts"],
    // The end-to-end tests need a build and a browser: see vitest.e2e.config.ts
    exclude: [...configDefaults.exclude, "test/e2e/**"],
  },
});
