DROP TABLE votes, objections, finishes;
ALTER TABLE answers DROP COLUMN points, DROP COLUMN match_key;
ALTER TABLE rounds DROP COLUMN scoring_index;
ALTER TABLE teams DROP COLUMN score;
ALTER TABLE games DROP COLUMN buffer_seconds, DROP COLUMN host_seen_at, DROP COLUMN host_away;
