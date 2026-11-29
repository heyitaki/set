CREATE TABLE type_stats_daily (
  uid TEXT NOT NULL,
  local_date TEXT NOT NULL,
  type_mask INTEGER NOT NULL,
  opportunities INTEGER NOT NULL DEFAULT 0,
  takes INTEGER NOT NULL DEFAULT 0,
  total_ms INTEGER NOT NULL DEFAULT 0,
  drill_attempts INTEGER NOT NULL DEFAULT 0,
  drill_correct INTEGER NOT NULL DEFAULT 0,
  drill_ms INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (uid, local_date, type_mask)
);
-- Resets and account deletion must clear daily counts even from older Workers.
CREATE TRIGGER type_stats_daily_deleted AFTER DELETE ON type_stats BEGIN
  DELETE FROM type_stats_daily WHERE uid = OLD.uid AND type_mask = OLD.type_mask;
END;
