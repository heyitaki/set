import type { Env } from "./index";

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const USERNAME_LOCK_MS = 30 * 24 * 60 * 60 * 1000;

interface UserRow {
  username: string | null;
  username_changed_at: number | null;
}

export async function getMe(uid: string, env: Env): Promise<Response> {
  const row = await env.DB.prepare("SELECT username, username_changed_at FROM users WHERE uid = ?")
    .bind(uid)
    .first<UserRow>();
  return Response.json({
    uid,
    username: row?.username ?? null,
    usernameChangedAt: row?.username_changed_at ?? null,
  });
}

/** req 26: the first pick is free; each later change sets the 30-day lock. */
export async function setUsername(uid: string, body: unknown, env: Env): Promise<Response> {
  const raw = (body as { username?: unknown } | null)?.username;
  const username = typeof raw === "string" ? raw.toLowerCase() : "";
  if (!USERNAME_RE.test(username)) {
    return Response.json({ error: "username_invalid" }, { status: 400 });
  }
  const row = await env.DB.prepare("SELECT username, username_changed_at FROM users WHERE uid = ?")
    .bind(uid)
    .first<UserRow>();
  if (row?.username === username) return getMe(uid, env);

  const now = Date.now();
  let changedAt: number | null = null;
  if (row?.username != null) {
    const until = (row.username_changed_at ?? -Infinity) + USERNAME_LOCK_MS;
    if (now < until) {
      return Response.json({ error: "username_locked", until }, { status: 409 });
    }
    changedAt = now;
  }
  try {
    await env.DB.prepare(
      `INSERT INTO users (uid, username, username_changed_at, created_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT (uid) DO UPDATE SET username = ?2, username_changed_at = ?3`,
    )
      .bind(uid, username, changedAt, now)
      .run();
  } catch (e) {
    // The NOCASE unique index makes uniqueness case-insensitive and race-free.
    if (String(e).includes("UNIQUE constraint failed")) {
      return Response.json({ error: "username_taken" }, { status: 409 });
    }
    throw e;
  }
  return getMe(uid, env);
}
