import { DurableObject } from "cloudflare:workers";
import { authenticate } from "./auth";
import { createChallenge, getChallenge, sendChallenge } from "./challenges";
import { challengeLeaderboard, dailyLeaderboard } from "./leaderboard";
import { submitResults } from "./results";
import { getStats } from "./stats";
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
    const route = `${request.method} ${url.pathname}`;
    if (route === "GET /health") return Response.json({ ok: true });
    let m: RegExpExecArray | null;
    if ((m = /^GET \/challenges\/([^/]+)$/.exec(route))) return getChallenge(m[1], env);

    const uid = await authenticate(request, env);
    if (!uid) return Response.json({ error: "unauthorized" }, { status: 401 });
    const friends = url.searchParams.get("tab") === "friends";
    switch (route) {
      case "GET /me":
        return getMe(uid, env);
      case "GET /stats":
        return getStats(uid, env);
      case "POST /challenges":
        return createChallenge(uid, await readJson(request), env);
      case "POST /results":
        return submitResults(uid, await readJson(request), env);
      case "PUT /me/username":
        return setUsername(uid, await readJson(request), env);
    }
    if ((m = /^GET \/daily\/(\d{4}-\d{2}-\d{2})\/leaderboard$/.exec(route)))
      return dailyLeaderboard(uid, m[1], friends, env);
    if ((m = /^GET \/challenges\/([^/]+)\/leaderboard$/.exec(route)))
      return challengeLeaderboard(uid, m[1], friends, env);
    if ((m = /^POST \/challenges\/([^/]+)\/send$/.exec(route)))
      return sendChallenge(uid, m[1], await readJson(request), env);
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
