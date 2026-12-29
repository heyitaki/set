import { withSentry } from "@sentry/cloudflare";
import { deleteAccount } from "./account";
import { authenticate } from "./auth";
import { createChallenge, getChallenge, sendChallenge } from "./challenges";
import {
  acceptFriend,
  inviteToRoom,
  listFriends,
  removeFriend,
  requestFriend,
  searchUsers,
} from "./friends";
import { challengeLeaderboard, dailyLeaderboard } from "./leaderboard";
import { appleAppSiteAssociation, basePath, linkFallbackPage, privacyPage } from "./links";
import { checkReceipts, deletePushToken, registerPushToken } from "./push";
import { startRanked, submitResults } from "./results";
import { getStats, resetStats } from "./stats";
import { createRoom, joinRoom, type RoomDO } from "./room/room-do";
import { getMe, setUsername } from "./users";

export { RoomDO } from "./room/room-do";

export interface Env {
  APP_NAME: string;
  APPLE_TEAM_ID: string;
  AUTH_EMULATOR: string;
  BUNDLE_ID: string;
  DB: D1Database;
  DOMAIN: string;
  /** Expo push API base; tests point it at a mocked endpoint. */
  EXPO_PUSH_URL: string;
  FIREBASE_PROJECT_ID: string;
  ROOM: DurableObjectNamespace<RoomDO>;
  SENTRY_DSN: string;
}

const handler = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/.well-known/apple-app-site-association")
      return appleAppSiteAssociation(env);
    // Hosted under DOMAIN's path (akshath.me/set) in production; local dev and tests call bare paths.
    const base = basePath(env);
    const pathname =
      base && url.pathname.startsWith(`${base}/`) ? url.pathname.slice(base.length) : url.pathname;
    const route = `${request.method} ${pathname}`;
    if (route === "GET /health") return Response.json({ ok: true });
    if (route === "GET /privacy") return privacyPage(env);
    const page = request.method === "GET" ? linkFallbackPage(pathname, env) : null;
    if (page) return page;
    let m: RegExpExecArray | null;
    if ((m = /^GET \/challenges\/([^/]+)$/.exec(route))) return getChallenge(m[1], env);
    // The token rides in the query (partysocket cannot set headers); joinRoom verifies it.
    if ((m = /^GET \/rooms\/([^/]+)\/ws$/.exec(route))) return joinRoom(request, m[1], env);

    const caller = await authenticate(request, env);
    if (!caller) return Response.json({ error: "unauthorized" }, { status: 401 });
    const { signedInAt, uid } = caller;
    const friends = url.searchParams.get("tab") === "friends";
    switch (route) {
      case "DELETE /me":
        return deleteAccount(uid, env);
      case "DELETE /stats":
        return resetStats(uid, env);
      case "DELETE /push-tokens":
        return deletePushToken(uid, await readJson(request), env);
      case "GET /friends":
        return listFriends(uid, env);
      case "GET /me":
        return getMe(uid, env);
      case "GET /stats":
        return getStats(uid, env, url.searchParams.getAll("since"));
      case "GET /users/search":
        return searchUsers(uid, url.searchParams.get("q"), env);
      case "POST /challenges":
        return createChallenge(uid, await readJson(request), env);
      case "POST /friends":
        return requestFriend(uid, await readJson(request), env);
      case "POST /results":
        return submitResults(uid, await readJson(request), env, signedInAt);
      case "POST /rooms":
        return createRoom(env);
      case "PUT /me/username":
        return setUsername(uid, await readJson(request), env);
      case "PUT /push-tokens":
        return registerPushToken(uid, await readJson(request), env);
    }
    if ((m = /^GET \/daily\/(\d{4}-\d{2}-\d{2})\/leaderboard$/.exec(route)))
      return dailyLeaderboard(uid, m[1], friends, env);
    if ((m = /^POST \/daily\/(\d{4}-\d{2}-\d{2})\/start$/.exec(route)))
      return startRanked(uid, { date: m[1] }, await readJson(request), env);
    if ((m = /^POST \/challenges\/([^/]+)\/start$/.exec(route)))
      return startRanked(uid, { challengeId: m[1] }, await readJson(request), env);
    if ((m = /^GET \/challenges\/([^/]+)\/leaderboard$/.exec(route)))
      return challengeLeaderboard(uid, m[1], friends, env);
    if ((m = /^POST \/challenges\/([^/]+)\/send$/.exec(route)))
      return sendChallenge(uid, m[1], await readJson(request), env);
    if ((m = /^POST \/friends\/([^/]+)\/accept$/.exec(route))) return acceptFriend(uid, m[1], env);
    if ((m = /^DELETE \/friends\/([^/]+)$/.exec(route))) return removeFriend(uid, m[1], env);
    if ((m = /^POST \/rooms\/([^/]+)\/invite$/.exec(route)))
      return inviteToRoom(uid, m[1], await readJson(request), env);
    return Response.json({ error: "not_found" }, { status: 404 });
  },

  // Cron Trigger every 30 minutes: push receipt cleanup.
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(checkReceipts(env));
  },
} satisfies ExportedHandler<Env>;

// Reports nothing while SENTRY_DSN is empty (req 40).
export default withSentry(
  (env) => ({ dsn: env.SENTRY_DSN, enabled: env.SENTRY_DSN !== "" }),
  handler,
);

/** The parsed JSON body, or null when it is missing or malformed. */
async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
