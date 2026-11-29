import { env, exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("serves the health route", async () => {
  const res = await exports.default.fetch("http://x/health");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});

it("applies the schema", async () => {
  const { results } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' AND name != 'd1_migrations' ORDER BY name",
  ).all<{ name: string }>();
  expect(results.map((r) => r.name)).toEqual([
    "challenge_entries",
    "challenges",
    "daily_entries",
    "deleted_accounts",
    "friendships",
    "match_players",
    "matches",
    "push_tickets",
    "push_tokens",
    "ranked_starts",
    "ratings",
    "results",
    "stats_resets",
    "type_stats",
    "type_stats_daily",
    "users",
  ]);
});
