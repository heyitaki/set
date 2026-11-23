import { defineConfig } from "vitest/config";

// Node-side server tests that drive wrangler itself (the Workers pool cannot spawn processes).
export default defineConfig({
  test: { include: ["test-node/**/*.test.ts"], testTimeout: 120_000, hookTimeout: 120_000 },
});
