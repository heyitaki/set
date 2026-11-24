// Single app config module (spec Architecture). Empty keys turn their feature into a no-op.
// app.config.ts mirrors the identity and Facebook constants; edit both on a rename.

export const APP_NAME = "Set";
export const DOMAIN = "akshath.me/set";
export const SCHEME = "set";
export const BUNDLE_ID = "me.akshath.set";

// Dev and e2e builds use wrangler dev on the host, reachable from the iOS simulator at localhost.
export const API_URL =
  process.env.NODE_ENV === "production" ? `https://${DOMAIN}` : "http://localhost:8787";

export const POSTHOG_KEY = "";
export const POSTHOG_HOST = "https://us.i.posthog.com";
export const SENTRY_DSN = "";
export const EXPO_PROJECT_ID = "f91c03bb-7407-4cb4-8e89-fd57a5ec7203";
export const HOT_UPDATER_URL = "";
export const HOT_UPDATER_API_KEY = "";

// Placeholders until the owner creates the Meta app (Post-Completion item 4).
export const FACEBOOK_APP_ID = "1716197673285259";
export const FACEBOOK_CLIENT_TOKEN = "9587a72acf11bf45a6a278fca00b9538";

// Dev and e2e builds talk to the local Firebase Auth emulator.
export const USE_AUTH_EMULATOR = process.env.NODE_ENV !== "production";
export const AUTH_EMULATOR_HOST = "localhost";
export const AUTH_EMULATOR_PORT = 9099;
