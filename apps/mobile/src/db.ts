import { compareResults, type Mode, type RankedResult } from "@trios/core";
import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";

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
CREATE TABLE IF NOT EXISTS sync_queue (result_id TEXT PRIMARY KEY REFERENCES results (id));
`;

let db: SQLiteDatabase | null = null;

function getDb(): SQLiteDatabase {
  if (!db) {
    db = openDatabaseSync("trios.db");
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
    if (r.uid) d.runSync("INSERT INTO sync_queue (result_id) VALUES (?)", r.id);
  });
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

/** Best stored result for `mode` other than `excludeId`, by the leaderboard ordering (req 15). */
export function personalBest(mode: Mode, excludeId: string): LocalResult | null {
  const rows = getDb().getAllSync<Row>(
    "SELECT * FROM results WHERE mode = ? AND id != ?",
    mode,
    excludeId,
  );
  let best: LocalResult | null = null;
  for (const r of rows.map(fromRow)) if (!best || compareResults(mode, r, best) < 0) best = r;
  return best;
}

/** Whether any result with this seed is stored, e.g. today's daily (Home's done or not done). */
export function hasPlayed(seed: string): boolean {
  return getDb().getFirstSync("SELECT 1 FROM results WHERE seed = ?", seed) !== null;
}
