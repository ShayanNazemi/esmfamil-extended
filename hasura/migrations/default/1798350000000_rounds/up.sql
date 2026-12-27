-- The mode is now chosen before each round, not once for the whole game.
ALTER TABLE games DROP COLUMN modes;

ALTER TABLE games DROP CONSTRAINT games_state_check;
ALTER TABLE games ADD CONSTRAINT games_state_check
  CHECK (state IN ('lobby', 'picking', 'writing', 'scoring', 'ended'));

CREATE TABLE rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games (id) ON DELETE CASCADE,
  number int NOT NULL,
  mode text CHECK (mode IN ('first', 'second', 'last')),
  letter text,
  -- When the letter was drawn, so every phone's animation stops together
  drawn_at timestamptz,
  starts_at timestamptz,
  ends_at timestamptz,
  ended_at timestamptz,
  ended_by text CHECK (ended_by IN ('finished', 'agreed', 'time')),
  finished_team_id uuid REFERENCES teams (id) ON DELETE SET NULL,
  UNIQUE (game_id, number)
);

CREATE TABLE answers (
  round_id uuid NOT NULL REFERENCES rounds (id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  category text NOT NULL,
  text text NOT NULL,
  PRIMARY KEY (round_id, team_id, category)
);

-- Teams that agree to stop a round with blanks
CREATE TABLE stop_votes (
  round_id uuid NOT NULL REFERENCES rounds (id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  PRIMARY KEY (round_id, team_id)
);
