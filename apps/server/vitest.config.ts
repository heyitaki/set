import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations(fileURLToPath(new URL("migrations", import.meta.url)));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          // Pinned test values, so the real ones in wrangler.jsonc never change what the tests expect.
          bindings: {
            APPLE_TEAM_ID: "XXXXXXXXXX",
            AUTH_EMULATOR: "true",
            BUNDLE_ID: "me.akshath.set",
            DOMAIN: "set.example",
            FIREBASE_PROJECT_ID: "demo-set",
            EXPO_PUSH_URL: "https://expo.test/push",
            // Empty turns Sentry off, so tests never report to production.
            SENTRY_DSN: "",
            TEST_MIGRATIONS: migrations,
          },
        },
      }),
    ],
    test: { include: ["test/**/*.test.ts"], setupFiles: ["./test/apply-migrations.ts"] },
  };
});
