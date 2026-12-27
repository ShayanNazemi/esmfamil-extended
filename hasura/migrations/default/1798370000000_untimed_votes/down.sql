ALTER TABLE objections ADD COLUMN ends_at timestamptz NOT NULL DEFAULT now() + interval '20 seconds';
CREATE INDEX ON objections (ends_at) WHERE rejected IS NULL;
