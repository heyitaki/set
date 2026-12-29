import { compareResults, type Mode, randomCode, type RankedResult } from "@set/core";
import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";
import { useSyncExternalStore } from "react";

/** A finished solo game or drill as stored on the device (spec Data model). */
export interface LocalResult extends RankedResult {
  challengeId: string | null;
  events: unknown[];
  /** Client-generated; the server's idempotency key (req 27). */
  id: string;
  localDate: string;
  mode: Mode;
  seed: string;
  /** Epoch ms when the first board was shown. */
  startedAt: number;
  /** Signed-in player at finish time, or null for a guest result. */
  uid: string | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS results (
  id TEXT PRIMARY KEY,
  uid TEXT,
  mode TEXT NOT NULL,
  seed TEXT NOT NULL,
  local_date TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  score INTEGER NOT NULL,
  misses INTEGER NOT NULL,
  mean_ms REAL,
  events_json TEXT NOT NULL,
  challenge_id TEXT
);
CREATE INDEX IF NOT EXISTS results_mode ON results (mode);
-- Results awaiting the server's acknowledgement; only uid may upload each one (req 27).
CREATE TABLE IF NOT EXISTS sync_queue (
  result_id TEXT PRIMARY KEY REFERENCES results (id),
  uid TEXT NOT NULL,
  guest_upload INTEGER NOT NULL
);
-- req 27's import record: at most one row per device, ever. Its id list is the
-- guest_upload rows queued in the same transaction.
CREATE TABLE IF NOT EXISTS guest_import (uid TEXT NOT NULL, created_at INTEGER NOT NULL);
-- One row per multiplayer game_over this device saw, for the streak (req 35).
CREATE TABLE IF NOT EXISTS multiplayer_games (
  id TEXT PRIMARY KEY,
  local_date TEXT NOT NULL,
  ended_at INTEGER NOT NULL,
  sets INTEGER NOT NULL,
  rank INTEGER NOT NULL
);
-- Reset stats: dailies whose games it cleared (still done for hasPlayed), and cleared games
-- kept only until they upload.
CREATE TABLE IF NOT EXISTS cleared_dailies (seed TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS cleared_results (id TEXT PRIMARY KEY);
`;

let db: SQLiteDatabase | null = null;

// Bumped on every stored game, sync ack, and stats reset (a failed one too: only its reply may be
// lost), so mounted screens (Home) re-read local rows and refetch server stats.
let version = 0;
const listeners = new Set<() => void>();
export function changed() {
  version++;
  listeners.forEach((l) => l());
}

/** Changes whenever stored games or the server's stats may have changed. */
export function useGamesVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}

function getDb(): SQLiteDatabase {
  if (!db) {
    db = openDatabaseSync("set.db");
    db.execSync(SCHEMA);
  }
  return db;
}

interface Row {
  challenge_id: string | null;
  duration_ms: number;
  events_json: string;
  id: string;
  local_date: string;
  mean_ms: number | null;
  misses: number;
  mode: Mode;
  score: number;
  seed: string;
  started_at: number;
  uid: string | null;
}

const fromRow = (r: Row): LocalResult => ({
  challengeId: r.challenge_id,
  durationMs: r.duration_ms,
  events: JSON.parse(r.events_json),
  id: r.id,
  localDate: r.local_date,
  meanMs: r.mean_ms,
  misses: r.misses,
  mode: r.mode,
  score: r.score,
  seed: r.seed,
  startedAt: r.started_at,
  uid: r.uid,
});

/** The device's local calendar date as `yyyy-mm-dd` (req 35's `localDate`). */
export function localDate(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/**
 * Stores a finished result. A signed-in result also joins the sync queue;
 * guest results upload only through the first-sign-in import (req 27).
 */
export function saveResult(r: LocalResult): void {
  const d = getDb();
  d.withTransactionSync(() => {
    d.runSync(
      `INSERT INTO results (id, uid, mode, seed, local_date, started_at, duration_ms, score,
         misses, mean_ms, events_json, challenge_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      r.id,
      r.uid,
      r.mode,
      r.seed,
      r.localDate,
      r.startedAt,
      r.durationMs,
      r.score,
      r.misses,
      r.meanMs,
      JSON.stringify(r.events),
      r.challengeId,
    );
    if (r.uid) {
      d.runSync(
        "INSERT INTO sync_queue (result_id, uid, guest_upload) VALUES (?, ?, 0)",
        r.id,
        r.uid,
      );
    }
  });
  changed();
}

export function getResult(id: string): LocalResult | null {
  const row = getDb().getFirstSync<Row>("SELECT * FROM results WHERE id = ?", id);
  return row ? fromRow(row) : null;
}

/** Ids waiting for the server's acknowledgement. */
export function queuedResultIds(): string[] {
  return getDb()
    .getAllSync<{ result_id: string }>("SELECT result_id FROM sync_queue")
    .map((r) => r.result_id);
}

export type QueuedResult = LocalResult & { guestUpload: boolean };

/** What `uid` may upload: its own results plus its share of the guest import. */
export function queuedResults(uid: string): QueuedResult[] {
  return getDb()
    .getAllSync<Row & { guest_upload: number }>(
      `SELECT r.*, q.guest_upload FROM sync_queue q JOIN results r ON r.id = q.result_id
       WHERE q.uid = ? ORDER BY r.started_at`,
      uid,
    )
    .map((r) => ({ ...fromRow(r), guestUpload: r.guest_upload === 1 }));
}

/** Drops ids the server acknowledged for `uid`. */
export function markSynced(uid: string, ids: string[]): void {
  const d = getDb();
  d.withTransactionSync(() => {
    for (const id of ids)
      d.runSync("DELETE FROM sync_queue WHERE result_id = ? AND uid = ?", id, uid);
    deleteCleared(d);
  });
  // The server now has these results, so its stats changed too.
  changed();
}

/** Immutable ids of stored games, for `clearGames` to leave any that finish later. */
export function gameIds(): { multiplayer: string; results: string } {
  const ids = (table: string) =>
    getDb().getFirstSync<{ ids: string }>(`SELECT json_group_array(id) AS ids FROM ${table}`)!.ids;
  return { multiplayer: ids("multiplayer_games"), results: ids("results") };
}

const NOT_CLEARED = "id NOT IN (SELECT id FROM cleared_results)";

/** Deletes cleared games nothing waits to upload any more. */
function deleteCleared(d: SQLiteDatabase): void {
  d.runSync(
    `DELETE FROM results WHERE NOT (${NOT_CLEARED}) AND id NOT IN (SELECT result_id FROM sync_queue)`,
  );
}

/**
 * Reset stats: deletes the games in `snapshot`, so personal bests and the
 * streak start over. A game still queued, perhaps for another account, is kept out of both and
 * deleted once it uploads, so its leaderboard entry still counts. The guest import record stays
 * (req 27: once per device).
 */
export function clearGames(snapshot: ReturnType<typeof gameIds>): void {
  const d = getDb();
  d.withTransactionSync(() => {
    d.runSync(
      "INSERT OR IGNORE INTO cleared_dailies SELECT seed FROM results WHERE id IN (SELECT value FROM json_each(?)) AND mode = 'daily'",
      snapshot.results,
    );
    d.runSync(
      "INSERT OR IGNORE INTO cleared_results SELECT id FROM results WHERE id IN (SELECT value FROM json_each(?))",
      snapshot.results,
    );
    deleteCleared(d);
    d.runSync(
      "DELETE FROM multiplayer_games WHERE id IN (SELECT value FROM json_each(?))",
      snapshot.multiplayer,
    );
  });
  changed();
}

type DailyRows = Map<string, RankedResult | null>;
const rowsByUid = new Map<string, DailyRows>();

/**
 * `uid`'s own Daily leaderboard row per seed (null: none) as the server last sent it. In memory,
 * outside the Daily screen, so a failed request after reopening the screen or switching accounts
 * cannot bring Play back.
 */
export function serverRows(uid: string): DailyRows {
  let rows = rowsByUid.get(uid);
  if (!rows) {
    rows = new Map();
    rowsByUid.set(uid, rows);
  }
  return rows;
}

/** Drops `uid`'s queued games and `serverRows`: its server account was deleted (req 30). */
export function dropQueued(uid: string): void {
  rowsByUid.delete(uid);
  const d = getDb();
  d.runSync("DELETE FROM sync_queue WHERE uid = ?", uid);
  deleteCleared(d);
}

/**
 * req 27: the device's first sign-in writes the import record, queueing every guest
 * result stored so far for `uid`. When a record already exists, later sign-ins (by any
 * account) import nothing and later guest results stay local.
 */
export function startGuestImport(uid: string): void {
  const d = getDb();
  d.withTransactionSync(() => {
    if (d.getFirstSync("SELECT 1 FROM guest_import")) return;
    d.runSync("INSERT INTO guest_import (uid, created_at) VALUES (?, ?)", uid, Date.now());
    d.runSync(
      `INSERT INTO sync_queue (result_id, uid, guest_upload)
       SELECT id, ?, 1 FROM results WHERE uid IS NULL`,
      uid,
    );
  });
}

/** Best stored result for `mode` other than `excludeId`, by the leaderboard ordering (req 15). */
export function personalBest(mode: Mode, excludeId: string): LocalResult | null {
  const rows = getDb().getAllSync<Row>(
    `SELECT * FROM results WHERE mode = ? AND id != ? AND ${NOT_CLEARED}`,
    mode,
    excludeId,
  );
  let best: LocalResult | null = null;
  for (const r of rows.map(fromRow)) if (!best || compareResults(mode, r, best) < 0) best = r;
  return best;
}

// A player's games on this device: their own plus guest games, which a first sign-in imports
// as theirs (req 27). Another account's games on a shared phone are not theirs.
const PLAYED_BY = "seed = ? AND (uid IS NULL OR uid IS ?)";

/**
 * Whether `uid` (null: a guest) finished `seed` on this device, e.g. today's daily, which
 * plays once. A daily whose games reset stats cleared stays done for everyone.
 */
export function hasPlayed(seed: string, uid: string | null): boolean {
  return (
    getDb().getFirstSync(
      `SELECT 1 FROM results WHERE ${PLAYED_BY} UNION ALL SELECT 1 FROM cleared_dailies WHERE seed = ?`,
      seed,
      uid,
      seed,
    ) !== null
  );
}

/** `uid`'s first kept game for `seed` on this device, like the daily leaderboard's first attempt. */
export function firstResult(seed: string, uid: string | null): LocalResult | null {
  const row = getDb().getFirstSync<Row>(
    `SELECT * FROM results WHERE ${PLAYED_BY} AND ${NOT_CLEARED} ORDER BY started_at LIMIT 1`,
    seed,
    uid,
  );
  return row ? fromRow(row) : null;
}

/** Req 35: a finished multiplayer game, stored locally like every other mode's game. */
export function saveMultiplayerGame(g: { rank: number; sets: number }): void {
  const now = new Date();
  getDb().runSync(
    "INSERT INTO multiplayer_games (id, local_date, ended_at, sets, rank) VALUES (?, ?, ?, ?, ?)",
    randomCode(16),
    localDate(now),
    now.getTime(),
    g.sets,
    g.rank,
  );

  // Subscribers re-render synchronously, which would hold the last set's haptic.
  setTimeout(changed, 100);
}

/** Every local date with a finished game of any mode, the streak's input (req 35). */
export function playedDates(): string[] {
  return getDb()
    .getAllSync<{ local_date: string }>(
      `SELECT local_date FROM results WHERE ${NOT_CLEARED}
       UNION SELECT local_date FROM multiplayer_games`,
    )
    .map((r) => r.local_date);
}
