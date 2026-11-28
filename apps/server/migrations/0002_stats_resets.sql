-- DELETE /stats: each player's latest stats reset. GET /stats counts only results received and
-- matches ended after reset_at, so the rows other players and leaderboards share stay.
CREATE TABLE stats_resets (
  uid TEXT PRIMARY KEY,
  reset_at INTEGER NOT NULL
);
