-- Votes on an objection stay open until every team has voted.
ALTER TABLE objections DROP COLUMN ends_at;
