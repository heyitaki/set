CREATE TABLE users (
  uid TEXT PRIMARY KEY,
  username TEXT UNIQUE COLLATE NOCASE,
  username_changed_at INTEGER,
  created_at INTEGER NOT NULL
);

-- One row per pair, stored with user_a < user_b.
CREATE TABLE friendships (
  user_a TEXT NOT NULL,
  user_b TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  requested_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
);
CREATE INDEX friendships_user_b ON friendships (user_b);

CREATE TABLE push_tokens (
  token TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX push_tokens_uid ON push_tokens (uid);

-- Expo push ticket ids awaiting a receipt check.
CREATE TABLE push_tickets (
  ticket_id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- id is client-generated so a replayed sync hits the primary key and stores nothing twice.
CREATE TABLE results (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  mode TEXT NOT NULL,
  seed TEXT NOT NULL,
  local_date TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  score INTEGER NOT NULL,
  misses INTEGER NOT NULL,
  mean_ms REAL,
  events_json TEXT NOT NULL,
  validated INTEGER NOT NULL,
  challenge_id TEXT,
  guest_upload INTEGER NOT NULL DEFAULT 0,
  received_at INTEGER NOT NULL
);
CREATE INDEX results_uid_mode ON results (uid, mode, local_date);
CREATE INDEX results_seed ON results (seed, uid);

CREATE TABLE type_stats (
  uid TEXT NOT NULL,
  type_mask INTEGER NOT NULL,
  opportunities INTEGER NOT NULL DEFAULT 0,
  takes INTEGER NOT NULL DEFAULT 0,
  total_ms INTEGER NOT NULL DEFAULT 0,
  drill_attempts INTEGER NOT NULL DEFAULT 0,
  drill_correct INTEGER NOT NULL DEFAULT 0,
  drill_ms INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (uid, type_mask)
);

-- Written only for a validated first attempt.
CREATE TABLE daily_entries (
  utc_date TEXT NOT NULL,
  uid TEXT NOT NULL,
  result_id TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  misses INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  PRIMARY KEY (utc_date, uid)
);

CREATE TABLE challenges (
  id TEXT PRIMARY KEY CHECK (length(id) = 8),
  creator_uid TEXT,
  mode TEXT NOT NULL,
  seed TEXT NOT NULL,
  source_result_id TEXT,
  created_at INTEGER NOT NULL
);

-- Written only for a validated first attempt.
CREATE TABLE challenge_entries (
  challenge_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  result_id TEXT NOT NULL,
  PRIMARY KEY (challenge_id, uid)
);

CREATE TABLE matches (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL,
  seed TEXT NOT NULL,
  team_mode INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL,
  ended_early INTEGER NOT NULL,
  events_json TEXT NOT NULL
);

-- uid is NULL for a seat whose account was deleted (req 30); ratings are ordinals.
CREATE TABLE match_players (
  match_id TEXT NOT NULL,
  uid TEXT,
  team_id INTEGER,
  sets INTEGER NOT NULL,
  misses INTEGER NOT NULL,
  rank INTEGER NOT NULL,
  local_date TEXT NOT NULL,
  rating_before REAL,
  rating_after REAL
);
CREATE INDEX match_players_match ON match_players (match_id);
CREATE INDEX match_players_uid ON match_players (uid);

CREATE TABLE ratings (
  uid TEXT PRIMARY KEY,
  mu REAL NOT NULL,
  sigma REAL NOT NULL,
  games INTEGER NOT NULL DEFAULT 0
);
