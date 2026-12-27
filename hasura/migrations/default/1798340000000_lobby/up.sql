CREATE TABLE games (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  join_code text NOT NULL UNIQUE CHECK (join_code ~ '^[0-9]{5}$'),
  state text NOT NULL DEFAULT 'lobby'
    CHECK (state IN ('lobby', 'writing', 'scoring', 'ended')),
  host_team_id uuid,
  modes text[] NOT NULL DEFAULT '{first,second,last}'
    CHECK (modes <@ '{first,second,last}' AND cardinality(modes) > 0),
  categories text[] NOT NULL,
  rounds int NOT NULL DEFAULT 5,
  time_limit_minutes int NOT NULL DEFAULT 20,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES games (id) ON DELETE CASCADE,
  -- Proves which phone is this team. Never give any role permission to read it.
  secret text NOT NULL,
  name text NOT NULL,
  -- The name without spelling differences, so two teams can't look the same.
  name_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (game_id, secret),
  UNIQUE (game_id, name_key)
);

ALTER TABLE games
  ADD FOREIGN KEY (host_team_id) REFERENCES teams (id) ON DELETE SET NULL;
