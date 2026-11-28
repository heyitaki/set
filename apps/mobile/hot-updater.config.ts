// hot-updater CLI config for OTA deploys (req 41). CI publishes on push to main with the
// HOT_UPDATER_* env from GitHub secrets; a local deploy reads .env.hotupdater (gitignored) per
// docs/SETUP.md.
import { d1Database, r2Storage } from "@hot-updater/cloudflare";
import { expo } from "@hot-updater/expo";
import { defineConfig } from "hot-updater";
import { apiKeys, insights, remoteConfig } from "hot-updater/plugins";
import { existsSync } from "node:fs";

if (existsSync(".env.hotupdater")) process.loadEnvFile(".env.hotupdater");

const env = (name: string) => process.env[name] ?? "";

export default defineConfig({
  build: expo(),
  storage: r2Storage({
    bucketName: env("HOT_UPDATER_CLOUDFLARE_R2_BUCKET_NAME"),
    accountId: env("HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID"),
    credentials: {
      accessKeyId: env("HOT_UPDATER_CLOUDFLARE_R2_ACCESS_KEY_ID"),
      secretAccessKey: env("HOT_UPDATER_CLOUDFLARE_R2_SECRET_ACCESS_KEY"),
    },
  }),
  database: d1Database({
    databaseId: env("HOT_UPDATER_CLOUDFLARE_D1_DATABASE_ID"),
    accountId: env("HOT_UPDATER_CLOUDFLARE_ACCOUNT_ID"),
    cloudflareApiToken: env("HOT_UPDATER_CLOUDFLARE_API_TOKEN"),
  }),
  // Matches the prebuilt OTA Worker's plugin list; `api-key create` refuses a config without apiKeys().
  plugins: [insights(), apiKeys(), remoteConfig()],
  // A bundle reaches only builds whose native fingerprint matches. hot-updater's Expo fingerprint
  // covers native package versions, patches, and engine settings, but not what prebuild writes from
  // the app config (Info.plist, entitlements, icon), so those inputs are added; CI rebuilds the app
  // whenever any of them change (.github/workflows/release.yml). Node modules and the generated
  // ios/ and android/ folders are never hashed, so CI and the Xcode build compute the same hash.
  updateStrategy: "fingerprint",
  fingerprint: { extraSources: ["app.config.ts", "GoogleService-Info.plist", "assets/icon.png"] },
});
