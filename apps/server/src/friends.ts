import { CODE_ALPHABET } from "@trios/core";
import type { Env } from "./index";
import { sendPush, type PushMessage } from "./push";

const MAX_RECIPIENTS = 50;
const SEARCH_LIMIT = 20;
const SEARCH_RE = /^[a-z0-9_]{1,20}$/;
const ROOM_CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{4}$`);

interface Person {
  uid: string;
  username: string | null;
}

/** The friendships key for a pair: stored with user_a < user_b. */
const pair = (a: string, b: string) => (a < b ? [a, b] : [b, a]);

export const usernameOf = async (uid: string, env: Env) =>
  (
    await env.DB.prepare("SELECT username FROM users WHERE uid = ?")
      .bind(uid)
      .first<{ username: string | null }>()
  )?.username ?? null;

/** GET /friends: accepted friends plus pending requests in each direction (req 28). */
export async function listFriends(uid: string, env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT f.other AS uid, u.username, f.status, f.requested_by FROM (
       SELECT CASE WHEN user_a = ?1 THEN user_b ELSE user_a END AS other, status, requested_by
       FROM friendships WHERE user_a = ?1 OR user_b = ?1) f
     LEFT JOIN users u ON u.uid = f.other ORDER BY u.username`,
  )
    .bind(uid)
    .all<Person & { requested_by: string; status: string }>();
  const pick = (keep: (r: (typeof results)[number]) => boolean) =>
    results.filter(keep).map((r) => ({ uid: r.uid, username: r.username }));
  return Response.json({
    friends: pick((r) => r.status === "accepted"),
    incoming: pick((r) => r.status === "pending" && r.requested_by !== uid),
    outgoing: pick((r) => r.status === "pending" && r.requested_by === uid),
  });
}

/** GET /users/search?q=<prefix>: username search for adding friends (req 28). */
export async function searchUsers(uid: string, q: string | null, env: Env): Promise<Response> {
  const prefix = (q ?? "").toLowerCase();
  if (!SEARCH_RE.test(prefix)) return Response.json({ error: "query_invalid" }, { status: 400 });
  const { results } = await env.DB.prepare(
    `SELECT uid, username FROM users WHERE username LIKE ?1 ESCAPE '\\' AND uid != ?2
     ORDER BY length(username), username LIMIT ?3`,
  )
    .bind(`${prefix.replace(/_/g, "\\_")}%`, uid, SEARCH_LIMIT)
    .all<Person>();
  return Response.json({ users: results });
}

/**
 * POST /friends `{username}`: sends a request, or accepts one the other user already sent.
 * Search, the profile QR, and the `/u/<username>` link all resolve to a username (req 28).
 */
export async function requestFriend(uid: string, body: unknown, env: Env): Promise<Response> {
  const raw = (body as { username?: unknown } | null)?.username;
  if (typeof raw !== "string") return Response.json({ error: "username_invalid" }, { status: 400 });
  const me = await usernameOf(uid, env);
  if (!me) return Response.json({ error: "username_required" }, { status: 409 });
  const target = await env.DB.prepare("SELECT uid FROM users WHERE username = ?")
    .bind(raw)
    .first<{ uid: string }>();
  if (!target) return Response.json({ error: "not_found" }, { status: 404 });
  if (target.uid === uid) return Response.json({ error: "self" }, { status: 400 });

  const [a, b] = pair(uid, target.uid);
  const existing = await env.DB.prepare(
    "SELECT status, requested_by FROM friendships WHERE user_a = ? AND user_b = ?",
  )
    .bind(a, b)
    .first<{ requested_by: string; status: string }>();
  if (existing?.status === "pending" && existing.requested_by !== uid) {
    return acceptFriend(uid, target.uid, env);
  }
  if (existing) return Response.json({ uid: target.uid, status: existing.status });
  const { meta } = await env.DB.prepare(
    `INSERT OR IGNORE INTO friendships (user_a, user_b, status, requested_by, created_at)
     VALUES (?, ?, 'pending', ?, ?)`,
  )
    .bind(a, b, uid, Date.now())
    .run();
  if (meta.changes) {
    await sendPush(env, [target.uid], {
      title: "Friend request",
      body: `${me} wants to be friends`,
      data: { type: "friend_request", uid },
    });
  }
  return Response.json({ uid: target.uid, status: "pending" }, { status: 201 });
}

/** POST /friends/<uid>/accept: accepts a pending request that `other` sent. */
export async function acceptFriend(uid: string, other: string, env: Env): Promise<Response> {
  const [a, b] = pair(uid, other);
  const { meta } = await env.DB.prepare(
    `UPDATE friendships SET status = 'accepted'
     WHERE user_a = ? AND user_b = ? AND status = 'pending' AND requested_by = ?`,
  )
    .bind(a, b, other)
    .run();
  if (!meta.changes) return Response.json({ error: "not_found" }, { status: 404 });
  await sendPush(env, [other], {
    title: "Friend request accepted",
    body: `${(await usernameOf(uid, env)) ?? "Someone"} accepted your friend request`,
    data: { type: "friend_accept", uid },
  });
  return Response.json({ uid: other, status: "accepted" });
}

/** DELETE /friends/<uid>: declines or cancels a request, or removes a friend. Idempotent. */
export async function removeFriend(uid: string, other: string, env: Env): Promise<Response> {
  const [a, b] = pair(uid, other);
  await env.DB.prepare("DELETE FROM friendships WHERE user_a = ? AND user_b = ?").bind(a, b).run();
  return Response.json({ ok: true });
}

/**
 * Pushes `msg` to the recipients in `{uids}` who are the caller's accepted friends and
 * returns them as `{sent}`. Backs challenge sends and room invites (reqs 15, 28, 29).
 */
export async function sendToFriends(
  uid: string,
  body: unknown,
  msg: PushMessage,
  env: Env,
): Promise<Response> {
  const uids = (body as { uids?: unknown } | null)?.uids;
  if (
    !Array.isArray(uids) ||
    uids.length > MAX_RECIPIENTS ||
    !uids.every((u) => typeof u === "string")
  ) {
    return Response.json({ error: "uids_invalid" }, { status: 400 });
  }
  const { results } = await env.DB.prepare(
    `SELECT CASE WHEN user_a = ?1 THEN user_b ELSE user_a END AS uid FROM friendships
     WHERE status = 'accepted' AND (user_a = ?1 OR user_b = ?1)`,
  )
    .bind(uid)
    .all<{ uid: string }>();
  const friends = new Set(results.map((r) => r.uid));
  const sent = [...new Set(uids as string[])].filter((u) => friends.has(u));
  await sendPush(env, sent, msg);
  return Response.json({ sent });
}

/** POST /rooms/<code>/invite `{uids}`: the lobby's "Invite friends" (reqs 17, 28). */
// Task 12's room registry should also reject codes for rooms that do not exist.
export async function inviteToRoom(
  uid: string,
  code: string,
  body: unknown,
  env: Env,
): Promise<Response> {
  if (!ROOM_CODE_RE.test(code)) return Response.json({ error: "not_found" }, { status: 404 });
  const me = (await usernameOf(uid, env)) ?? "A friend";
  return sendToFriends(
    uid,
    body,
    {
      title: "Room invite",
      body: `${me} invited you to room ${code}`,
      data: { type: "room_invite", code },
    },
    env,
  );
}
