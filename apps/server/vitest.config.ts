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
          // Pinned to the shipped placeholders, so the owner's real values in wrangler.jsonc
          // (docs/SETUP.md) never change what the tests expect.
          bindings: {
            APPLE_TEAM_ID: "XXXXXXXXXX",
            AUTH_EMULATOR: "true",
            BUNDLE_ID: "com.example.trios",
            DOMAIN: "trios.example",
            FIREBASE_PROJECT_ID: "demo-trios",
            EXPO_PUSH_URL: "https://expo.test/push",
            TEST_MIGRATIONS: migrations,
          },
        },
      }),
    ],
    test: { include: ["test/**/*.test.ts"], setupFiles: ["./test/apply-migrations.ts"] },
  };
});
