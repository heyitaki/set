import type { Env } from "./index";

/**
 * DELETE /me (req 30): one batch deletes every row keyed by the uid and anonymizes the rows
 * other players still need. Match rows keep the seat with uid NULL; created challenges stay
 * playable with creator_uid NULL.
 */
export async function deleteAccount(uid: string, env: Env): Promise<Response> {
  const run = (sql: string) => env.DB.prepare(sql).bind(uid);
  await env.DB.batch([
    run("DELETE FROM users WHERE uid = ?1"),
    run("DELETE FROM friendships WHERE user_a = ?1 OR user_b = ?1"),
    run("DELETE FROM push_tickets WHERE token IN (SELECT token FROM push_tokens WHERE uid = ?1)"),
    run("DELETE FROM push_tokens WHERE uid = ?1"),
    run("DELETE FROM results WHERE uid = ?1"),
    run("DELETE FROM type_stats WHERE uid = ?1"),
    run("DELETE FROM ratings WHERE uid = ?1"),
    run("DELETE FROM daily_entries WHERE uid = ?1"),
    run("DELETE FROM challenge_entries WHERE uid = ?1"),
    run("UPDATE match_players SET uid = NULL WHERE uid = ?1"),
    run("UPDATE challenges SET creator_uid = NULL WHERE creator_uid = ?1"),
  ]);
  return Response.json({ deleted: true });
}
