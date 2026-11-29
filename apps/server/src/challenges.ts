import {
  humanPace,
  MASKABLE_MODES,
  MODES,
  type Mode,
  newSeed,
  parseSeed,
  randomCode,
  replay,
} from "@set/core";
import { sendToFriends, usernameOf } from "./friends";
import type { Env } from "./index";

const ID_LENGTH = 8;

interface ChallengeRow {
  id: string;
  mode: Mode;
  seed: string;
}

const view = (c: ChallengeRow, env: Env) => ({
  id: c.id,
  mode: c.mode,
  seed: c.seed,
  url: `https://${env.DOMAIN}/c/${c.id}`,
});

/** The seed for a fresh challenge from a start screen, or null when the request is malformed. */
function freshSeed(mode: unknown, targetMask: unknown): string | null {
  if (!MODES.includes(mode as Mode) || mode === "daily") return null;
  if (targetMask === undefined) return newSeed(mode as Exclude<Mode, "daily">);
  if (!Number.isInteger(targetMask) || (targetMask as number) < 1 || (targetMask as number) > 15)
    return null;
  if (!MASKABLE_MODES.includes(mode as Mode)) return null;
  return newSeed(mode as Exclude<Mode, "daily">, targetMask as number);
}

/**
 * POST /challenges (req 15): `{mode, targetMask?}` for "Challenge a friend" (fresh seed), or
 * `{resultId, seed?}` for "Share as challenge", which reuses the result's seed and enters it if eligible.
 * `seed` covers a result that never uploads (a guest game after the import, req 27): the
 * challenge is created from it, with no entry.
 */
export async function createChallenge(uid: string, body: unknown, env: Env): Promise<Response> {
  const { mode, resultId, seed: localSeed, targetMask } = (body ?? {}) as Record<string, unknown>;
  let seed: string;
  let source: { id: string; ranks: boolean } | null = null;
  if (typeof resultId === "string") {
    const result = await env.DB.prepare(
      "SELECT id, mode, seed, challenge_id, events_json, validated, guest_upload FROM results WHERE id = ? AND uid = ?",
    )
      .bind(resultId, uid)
      .first<{
        challenge_id: string | null;
        events_json: string;
        guest_upload: number;
        id: string;
        mode: Mode;
        seed: string;
        validated: number;
      }>();
    if (!result) {
      if (typeof localSeed !== "string" || !parseSeed(localSeed))
        return Response.json({ error: "result_not_found" }, { status: 404 });
      if (parseSeed(localSeed)!.mode === "daily")
        return Response.json({ error: "mode_invalid" }, { status: 400 });
      seed = localSeed;
    } else if (result.mode === "daily") {
      return Response.json({ error: "mode_invalid" }, { status: 400 });
    } else {
      // A result already played for a challenge shares that challenge.
      if (result.challenge_id) {
        const existing = await env.DB.prepare("SELECT id, mode, seed FROM challenges WHERE id = ?")
          .bind(result.challenge_id)
          .first<ChallengeRow>();
        if (existing) return Response.json(view(existing, env));
      }
      seed = result.seed;
      // Replays only a result the flags have not already ruled out: up to 2000 events.
      const out =
        result.validated === 1 && result.guest_upload === 0
          ? replay(result.mode, result.seed, JSON.parse(result.events_json))
          : null;
      source = { id: result.id, ranks: !!out?.ok && humanPace(result.mode, out.result) };
    }
  } else {
    const fresh = freshSeed(mode, targetMask);
    if (!fresh) return Response.json({ error: "mode_invalid" }, { status: 400 });
    seed = fresh;
  }
  const challengeMode = seed.split(":")[0] as Mode;
  for (let attempt = 0; ; attempt++) {
    const id = randomCode(ID_LENGTH);
    const stmts = [
      env.DB.prepare(
        `INSERT INTO challenges (id, creator_uid, mode, seed, source_result_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(id, uid, challengeMode, seed, source?.id ?? null, Date.now()),
    ];
    if (source) {
      // Even an unranked source uses up the creator's first attempt.
      stmts.push(
        env.DB.prepare("UPDATE results SET challenge_id = ?1 WHERE id = ?2").bind(id, source.id),
      );
      if (source.ranks)
        stmts.push(
          env.DB.prepare(
            `INSERT INTO challenge_entries (challenge_id, uid, result_id)
           SELECT ?1, uid, id FROM results WHERE id = ?2 AND validated = 1 AND guest_upload = 0`,
          ).bind(id, source.id),
        );
    }
    try {
      await env.DB.batch(stmts);
    } catch (e) {
      // 31^8 ids make a collision rare; retry a few times with a new id.
      if (attempt < 3 && String(e).includes("UNIQUE constraint failed: challenges.id")) continue;
      throw e;
    }
    return Response.json(view({ id, mode: challengeMode, seed }, env), { status: 201 });
  }
}

/** GET /challenges/<id>, unauthenticated so guests can play a shared link (req 15). */
export async function getChallenge(id: string, env: Env): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT c.id, c.mode, c.seed, u.username AS creator
     FROM challenges c LEFT JOIN users u ON u.uid = c.creator_uid WHERE c.id = ?`,
  )
    .bind(id)
    .first<ChallengeRow & { creator: string | null }>();
  if (!row) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json({ ...view(row, env), creator: row.creator });
}

/** POST /challenges/<id>/send `{uids}`: "challenge received" to the chosen friends (reqs 15, 29). */
export async function sendChallenge(
  uid: string,
  id: string,
  body: unknown,
  env: Env,
): Promise<Response> {
  const exists = await env.DB.prepare("SELECT 1 FROM challenges WHERE id = ?").bind(id).first();
  if (!exists) return Response.json({ error: "not_found" }, { status: 404 });
  return sendToFriends(
    uid,
    body,
    {
      title: "Challenge received",
      body: `${(await usernameOf(uid, env)) ?? "A friend"} challenged you`,
      data: { type: "challenge_received", challengeId: id },
    },
    env,
  );
}
