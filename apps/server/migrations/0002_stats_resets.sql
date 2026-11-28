-- DELETE /stats: each player's stats cutoff. GET /stats leaves out games up to reset_at, so the rows other players and leaderboards share stay.
CREATE TABLE stats_resets (
  uid TEXT PRIMARY KEY,
  reset_at INTEGER NOT NULL
);
-- Account deletion by a Worker from before this table must leave no reset row either.
CREATE TRIGGER stats_resets_user_deleted AFTER DELETE ON users BEGIN
  DELETE FROM stats_resets WHERE uid = OLD.uid;
END;
CREATE TRIGGER stats_resets_results_deleted AFTER DELETE ON results BEGIN
  DELETE FROM stats_resets WHERE uid = OLD.uid;
END;
