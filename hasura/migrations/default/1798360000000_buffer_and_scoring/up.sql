ALTER TABLE games
  -- How long the others may go on once a team has finished
  ADD COLUMN buffer_seconds int NOT NULL DEFAULT 30,
  ADD COLUMN host_seen_at timestamptz NOT NULL DEFAULT now(),
  -- The host's phone has been silent for a while, so another team may take over
  ADD COLUMN host_away boolean NOT NULL DEFAULT false;

ALTER TABLE teams ADD COLUMN score int NOT NULL DEFAULT 0;

-- Which category is being scored. Past the last one, the round is settled.
ALTER TABLE rounds ADD COLUMN scoring_index int NOT NULL DEFAULT 0;

ALTER TABLE answers
  ADD COLUMN points int NOT NULL DEFAULT 0,
  -- Set when the host says that differently written answers are the same
  ADD COLUMN match_key text;

-- Teams that have finished a round. Their answers are locked.
CREATE TABLE finishes (
  round_id uuid NOT NULL REFERENCES rounds (id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  PRIMARY KEY (round_id, team_id)
);

CREATE TABLE objections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES rounds (id) ON DELETE CASCADE,
  category text NOT NULL,
  -- Every team that gave this answer: they are judged together
  team_ids uuid[] NOT NULL,
  by_team_id uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  ends_at timestamptz NOT NULL,
  -- Empty while the vote is open
  rejected boolean
);
CREATE INDEX ON objections (round_id);
CREATE INDEX ON objections (ends_at) WHERE rejected IS NULL;

CREATE TABLE votes (
  objection_id uuid NOT NULL REFERENCES objections (id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  reject boolean NOT NULL,
  PRIMARY KEY (objection_id, team_id)
);
