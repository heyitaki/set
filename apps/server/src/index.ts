import { DurableObject } from "cloudflare:workers";

export interface Env {
  APP_NAME: string;
  APPLE_TEAM_ID: string;
  AUTH_EMULATOR: string;
  BUNDLE_ID: string;
  DB: D1Database;
  DOMAIN: string;
  FIREBASE_PROJECT_ID: string;
  ROOM: DurableObjectNamespace<RoomDO>;
  SENTRY_DSN: string;
}

// Placeholder until Task 12 rebuilds it on partyserver.
export class RoomDO extends DurableObject<Env> {}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true });
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
