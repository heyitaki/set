// Single app config module (spec Architecture). Empty keys turn their feature into a no-op.
// app.config.ts mirrors the identity and Facebook constants; edit both on a rename.

export const APP_NAME = "Trios";
export const DOMAIN = "trios.example";
export const SCHEME = "trios";
export const BUNDLE_ID = "com.example.trios";

// Dev and e2e builds use wrangler dev on the host, reachable from the iOS simulator at localhost.
export const API_URL =
  process.env.NODE_ENV === "production" ? `https://${DOMAIN}` : "http://localhost:8787";

export const POSTHOG_KEY = "";
export const POSTHOG_HOST = "https://us.i.posthog.com";
export const SENTRY_DSN = "";
export const EXPO_PROJECT_ID = "";
export const HOT_UPDATER_URL = "";
export const HOT_UPDATER_API_KEY = "";

// Placeholders until the owner creates the Meta app (Post-Completion item 4).
export const FACEBOOK_APP_ID = "000000000000000";
export const FACEBOOK_CLIENT_TOKEN = "00000000000000000000000000000000";

// Dev and e2e builds talk to the local Firebase Auth emulator.
export const USE_AUTH_EMULATOR = process.env.NODE_ENV !== "production";
export const AUTH_EMULATOR_HOST = "localhost";
export const AUTH_EMULATOR_PORT = 9099;
