import { DurableObject } from "cloudflare:workers";
import { authenticate } from "./auth";
import { getMe, setUsername } from "./users";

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
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true });
    }
    const uid = await authenticate(request, env);
    if (!uid) return Response.json({ error: "unauthorized" }, { status: 401 });
    const route = `${request.method} ${url.pathname}`;
    switch (route) {
      case "GET /me":
        return getMe(uid, env);
      case "PUT /me/username":
        return setUsername(uid, await readJson(request), env);
    }
    return Response.json({ error: "not_found" }, { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/** The parsed JSON body, or null when it is missing or malformed. */
async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
