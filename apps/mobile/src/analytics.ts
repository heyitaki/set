import * as Sentry from "@sentry/react-native";
import PostHog from "posthog-react-native";
import { POSTHOG_HOST, POSTHOG_KEY, SENTRY_DSN } from "./config";

// Req 40: Sentry is a no-op without a DSN.
if (SENTRY_DSN) Sentry.init({ dsn: SENTRY_DSN });

// Req 39: PostHog is disabled when the key is empty.
const posthog = POSTHOG_KEY ? new PostHog(POSTHOG_KEY, { host: POSTHOG_HOST }) : null;

/** Req 39's event names. */
export type Event =
  | "app_open"
  | "challenge_created"
  | "challenge_opened"
  | "challenge_played"
  | "daily_played"
  | "friend_added"
  | "match_finished"
  | "mode_finished"
  | "mode_started"
  | "room_created"
  | "room_joined"
  | "sign_in";

export function track(event: Event, props?: Record<string, string | number>): void {
  posthog?.capture(event, props);
}

/** Identifies by uid after sign-in; null on sign-out starts a fresh anonymous id. */
export function identify(uid: string | null): void {
  if (uid) posthog?.identify(uid);
  else posthog?.reset();
}
