DROP TABLE stop_votes, answers, rounds;
UPDATE games SET state = 'ended' WHERE state = 'picking';
ALTER TABLE games DROP CONSTRAINT games_state_check;
ALTER TABLE games ADD CONSTRAINT games_state_check
  CHECK (state IN ('lobby', 'writing', 'scoring', 'ended'));
ALTER TABLE games ADD COLUMN modes text[] NOT NULL DEFAULT '{first,second,last}'
  CHECK (modes <@ '{first,second,last}' AND cardinality(modes) > 0);
