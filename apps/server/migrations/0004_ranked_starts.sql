-- The first start of a ranked game per player: key is the Daily seed or 'challenge:<id>'.
CREATE TABLE ranked_starts (
  key TEXT NOT NULL,
  uid TEXT NOT NULL,
  result_id TEXT NOT NULL,
  PRIMARY KEY (key, uid)
);
