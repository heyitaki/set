import type { Env } from "./index";

const SEND_CHUNK = 100;
const RECEIPT_CHUNK = 1000;
const RECEIPT_DELAY_MS = 15 * 60_000;
// Expo keeps receipts for about a day; a ticket with no receipt by then never gets one.
const RECEIPT_TTL_MS = 24 * 60 * 60_000;
const TOKEN_RE = /^Expo(nent)?PushToken\[[^\]]{1,200}\]$/;

/** The data payload of each of req 29's pushes, read by the app's notification handlers. */
export type PushData =
  | { challengeId: string; type: "challenge_beaten" | "challenge_received" }
  | { code: string; type: "room_invite" }
  | { type: "friend_accept" | "friend_request"; uid: string };

export interface PushMessage {
  body: string;
  data: PushData;
  title: string;
}

interface ExpoResult {
  details?: { error?: string };
  id?: string;
  status: "error" | "ok";
}

async function expo<T>(env: Env, path: string, body: unknown): Promise<T> {
  const res = await fetch(`${env.EXPO_PUSH_URL}/${path}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`expo ${path} ${res.status}`);
  return (await res.json<{ data: T }>()).data;
}

const chunks = <T>(xs: T[], n: number) =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/**
 * Sends `msg` to every registered device of `uids` (req 29) and stores each ticket id for the
 * receipt check. A ticket-level `DeviceNotRegistered` deletes the token at once. A push is
 * best effort: a failure is logged and never fails the request that triggered it.
 */
// ponytail: awaited inline rather than ctx.waitUntil, so a send adds Expo's latency to the request; fine at friends scale.
export async function sendPush(env: Env, uids: string[], msg: PushMessage): Promise<void> {
  if (uids.length === 0) return;
  try {
    const { results } = await env.DB.prepare(
      `SELECT token FROM push_tokens WHERE uid IN (SELECT value FROM json_each(?))`,
    )
      .bind(JSON.stringify(uids))
      .all<{ token: string }>();
    for (const tokens of chunks(
      results.map((r) => r.token),
      SEND_CHUNK,
    )) {
      const tickets = await expo<ExpoResult[]>(
        env,
        "send",
        tokens.map((to) => ({ to, sound: "default", ...msg })),
      );
      const now = Date.now();
      const stmts = tickets.flatMap((t, i) => {
        if (t.status === "ok" && t.id) {
          return [
            env.DB.prepare(
              "INSERT OR IGNORE INTO push_tickets (ticket_id, token, created_at) VALUES (?, ?, ?)",
            ).bind(t.id, tokens[i], now),
          ];
        }
        if (t.details?.error === "DeviceNotRegistered") {
          return [env.DB.prepare("DELETE FROM push_tokens WHERE token = ?").bind(tokens[i])];
        }
        return [];
      });
      if (stmts.length) await env.DB.batch(stmts);
    }
  } catch (e) {
    console.error("push send failed", msg.data.type, e);
  }
}

/**
 * The 30-minute Cron Trigger: fetches receipts for tickets older than 15 minutes, deletes the
 * token on `DeviceNotRegistered`, and deletes every checked ticket, plus tickets past Expo's
 * receipt lifetime that will never get one.
 */
export async function checkReceipts(env: Env): Promise<void> {
  const now = Date.now();
  const { results } = await env.DB.prepare(
    "SELECT ticket_id, token, created_at FROM push_tickets WHERE created_at <= ?",
  )
    .bind(now - RECEIPT_DELAY_MS)
    .all<{ created_at: number; ticket_id: string; token: string }>();
  for (const batch of chunks(results, RECEIPT_CHUNK)) {
    const receipts = await expo<Record<string, ExpoResult>>(env, "getReceipts", {
      ids: batch.map((t) => t.ticket_id),
    });
    const stmts = batch.flatMap((t) => {
      const r = receipts[t.ticket_id];
      if (!r && t.created_at > now - RECEIPT_TTL_MS) return [];
      const del = env.DB.prepare("DELETE FROM push_tickets WHERE ticket_id = ?").bind(t.ticket_id);
      if (r?.details?.error !== "DeviceNotRegistered") return [del];
      return [del, env.DB.prepare("DELETE FROM push_tokens WHERE token = ?").bind(t.token)];
    });
    if (stmts.length) await env.DB.batch(stmts);
  }
}

/** PUT /push-tokens `{token}`: registers the device for the caller, taking it from any other uid. */
export async function registerPushToken(uid: string, body: unknown, env: Env): Promise<Response> {
  const token = (body as { token?: unknown } | null)?.token;
  if (typeof token !== "string" || !TOKEN_RE.test(token)) {
    return Response.json({ error: "token_invalid" }, { status: 400 });
  }
  await env.DB.prepare(
    `INSERT INTO push_tokens (token, uid, updated_at) VALUES (?1, ?2, ?3)
     ON CONFLICT (token) DO UPDATE SET uid = ?2, updated_at = ?3`,
  )
    .bind(token, uid, Date.now())
    .run();
  return Response.json({ ok: true });
}

/** DELETE /push-tokens `{token}`: on sign-out, so the device stops getting the user's pushes. */
export async function deletePushToken(uid: string, body: unknown, env: Env): Promise<Response> {
  const token = (body as { token?: unknown } | null)?.token;
  if (typeof token !== "string") return Response.json({ error: "token_invalid" }, { status: 400 });
  await env.DB.prepare("DELETE FROM push_tokens WHERE token = ? AND uid = ?")
    .bind(token, uid)
    .run();
  return Response.json({ ok: true });
}
