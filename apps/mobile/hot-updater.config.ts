// hot-updater CLI config for OTA deploys (req 41). Never run by the loop; the owner fills
// .env.hotupdater (gitignored) on Node 24.22.1+ per docs/SETUP.md.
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
  updateStrategy: "appVersion",
});
