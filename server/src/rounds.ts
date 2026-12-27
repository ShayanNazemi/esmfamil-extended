import { randomInt } from "node:crypto"
import type { Db } from "./db.ts"
import {
  currentRound,
  hostedGame,
  ownGame,
  Refusal,
  teamIds,
  type Action,
  type Game,
} from "./game.ts"
import { faultIn, LETTERS, MAX_ANSWER_LENGTH, tidy } from "./rules.ts"
import { rescore } from "./scoring.ts"

const COUNTDOWN_SECONDS = 3

/** The round being written, refusing requests meant for an earlier one. */
async function writingRound(db: Db, game: Game, roundId: unknown) {
  const round = await currentRound(db, game)
  if (game.state !== "writing" || round.id !== roundId) {
    throw new Refusal("round-over")
  }
  return round
}

async function beginRound(db: Db, game: Game, number: number) {
  await db.query("INSERT INTO rounds (game_id, number) VALUES ($1, $2)", [
    game.id,
    number,
  ])
  await db.query("UPDATE games SET state = 'picking' WHERE id = $1", [game.id])
}

/**
 * The caller must hold the lock on the game, so a round can only end once. If a
 * team had finished, that's why the round ended, however the others' time went.
 */
export async function endRound(
  db: Db,
  gameId: string,
  otherwise: "agreed" | "time"
) {
  const { rows } = await db.query<{ id: string }>(
    `UPDATE rounds SET ended_at = clock_timestamp(), ended_by =
       CASE WHEN finished_team_id IS NULL THEN $2 ELSE 'finished' END
     WHERE game_id = $1 AND ended_at IS NULL RETURNING id`,
    [gameId, otherwise]
  )
  if (!rows[0]) return
  await rescore(db, rows[0].id)
  await db.query("UPDATE games SET state = 'scoring' WHERE id = $1", [gameId])
}

async function hasFinished(db: Db, roundId: string, teamId: string) {
  const { rowCount } = await db.query(
    "SELECT 1 FROM finishes WHERE round_id = $1 AND team_id = $2",
    [roundId, teamId]
  )
  return Boolean(rowCount)
}

/** Nobody has to wait once every team has finished or agreed to stop. */
async function endIfAllAreDone(db: Db, gameId: string, roundId: string) {
  const { rows } = await db.query<{ team_id: string }>(
    `SELECT team_id FROM finishes WHERE round_id = $1
     UNION SELECT team_id FROM stop_votes WHERE round_id = $1`,
    [roundId]
  )
  const done = new Set(rows.map((row) => row.team_id))
  const teams = await teamIds(db, gameId)
  if (teams.every((id) => done.has(id))) await endRound(db, gameId, "agreed")
}

async function store(db: Db, roundId: string, teamId: string, value: unknown) {
  if (!Array.isArray(value)) throw new Refusal("bad-request")
  // The last one counts if a category appears twice.
  const answers = new Map<string, string>(
    value.map((item) => [
      String(item?.category),
      [...tidy(String(item?.text ?? ""))].slice(0, MAX_ANSWER_LENGTH).join(""),
    ])
  )
  // Joining on the game's own categories drops any that were made up.
  await db.query(
    `INSERT INTO answers (round_id, team_id, category, text)
     SELECT rounds.id, $2, sent.category, sent.text
     FROM unnest($3::text[], $4::text[]) AS sent (category, text)
     JOIN rounds ON rounds.id = $1
     JOIN games ON games.id = rounds.game_id
       AND sent.category = ANY (games.categories)
     ON CONFLICT (round_id, team_id, category) DO UPDATE SET text = excluded.text`,
    [roundId, teamId, [...answers.keys()], [...answers.values()]]
  )
}

export const roundActions: Record<string, Action> = {
  async startGame(db, _input, teamId) {
    const game = await hostedGame(db, teamId, "lobby")
    const { rowCount } = await db.query(
      "SELECT 1 FROM teams WHERE game_id = $1",
      [game.id]
    )
    if ((rowCount ?? 0) < 2) throw new Refusal("too-few-teams")
    await beginRound(db, game, 1)
    return { ok: true }
  },

  /** Changing the mode also clears the letter, which may not suit the new one. */
  async pickMode(db, input, teamId) {
    const game = await hostedGame(db, teamId, "picking")
    if (!Object.hasOwn(LETTERS, String(input.mode))) {
      throw new Refusal("bad-request")
    }
    const round = await currentRound(db, game)
    await db.query(
      `UPDATE rounds SET mode = $2, letter = NULL, drawn_at = NULL
       WHERE id = $1 AND mode IS DISTINCT FROM $2`,
      [round.id, input.mode]
    )
    return { ok: true }
  },

  /** Draws a letter, or another one, avoiding those used earlier in the game. */
  async drawLetter(db, _input, teamId) {
    const game = await hostedGame(db, teamId, "picking")
    const round = await currentRound(db, game)
    if (!round.mode) throw new Refusal("bad-request")
    const { rows } = await db.query<{ letter: string }>(
      "SELECT letter FROM rounds WHERE game_id = $1 AND mode = $2 AND id <> $3",
      [game.id, round.mode, round.id]
    )
    const used = rows.map((row) => row.letter)
    const others = LETTERS[round.mode].filter((item) => item !== round.letter)
    const fresh = others.filter((item) => !used.includes(item))
    const choices = fresh.length ? fresh : others
    await db.query(
      "UPDATE rounds SET letter = $2, drawn_at = clock_timestamp() WHERE id = $1",
      [round.id, choices[randomInt(choices.length)]]
    )
    return { ok: true }
  },

  async startRound(db, _input, teamId) {
    const game = await hostedGame(db, teamId, "picking")
    const round = await currentRound(db, game)
    if (!round.letter) throw new Refusal("bad-request")
    await db.query(
      `UPDATE rounds SET
         starts_at = clock_timestamp() + make_interval(secs => $2),
         ends_at = clock_timestamp() + make_interval(secs => $2, mins =>
           (SELECT time_limit_minutes FROM games WHERE id = $3))
       WHERE id = $1`,
      [round.id, COUNTDOWN_SECONDS, game.id]
    )
    await db.query("UPDATE games SET state = 'writing' WHERE id = $1", [game.id])
    return { ok: true }
  },

  async saveAnswers(db, input, teamId) {
    const game = await ownGame(db, teamId)
    const round = await currentRound(db, game)
    const open = game.state === "writing" || round.just_ended
    if (
      !open ||
      round.id !== input.roundId ||
      (await hasFinished(db, round.id, teamId!))
    ) {
      throw new Refusal("round-over")
    }
    await store(db, round.id, teamId!, input.answers)
    if (round.just_ended) await rescore(db, round.id)
    return { ok: true }
  },

  /**
   * Locks this team's answers. The first to finish also starts the buffer: the
   * time the others still have. The game is locked meanwhile, so only one team
   * can be the first.
   */
  async finishRound(db, input, teamId) {
    const game = await ownGame(db, teamId)
    const round = await writingRound(db, game, input.roundId)
    if (await hasFinished(db, round.id, teamId!)) return { ok: true }
    await store(db, round.id, teamId!, input.answers)
    const { rows } = await db.query<{ text: string | null }>(
      `SELECT answers.text FROM games
       CROSS JOIN unnest(games.categories) AS wanted (category)
       LEFT JOIN answers ON answers.round_id = $2 AND answers.team_id = $3
         AND answers.category = wanted.category
       WHERE games.id = $1`,
      [game.id, round.id, teamId]
    )
    if (rows.some(({ text }) => faultIn(text ?? "", round.mode!, round.letter!))) {
      throw new Refusal("incomplete")
    }
    await db.query("INSERT INTO finishes (round_id, team_id) VALUES ($1, $2)", [
      round.id,
      teamId,
    ])
    // The buffer never makes a round longer than its time limit.
    const { rows: first } = await db.query<{ buffer_seconds: number }>(
      `UPDATE rounds SET finished_team_id = $2, ends_at = least(
         ends_at, clock_timestamp() + make_interval(secs => games.buffer_seconds))
       FROM games WHERE rounds.id = $1 AND games.id = rounds.game_id
         AND finished_team_id IS NULL
       RETURNING games.buffer_seconds`,
      [round.id, teamId]
    )
    if (first[0]?.buffer_seconds === 0) await endRound(db, game.id, "time")
    else await endIfAllAreDone(db, game.id, round.id)
    return { ok: true }
  },

  /** Agreeing to stop with blanks, or taking that back. */
  async voteToStop(db, input, teamId) {
    const game = await ownGame(db, teamId)
    const round = await writingRound(db, game, input.roundId)
    await db.query(
      input.agree === true
        ? "INSERT INTO stop_votes (round_id, team_id) VALUES ($1, $2) ON CONFLICT DO NOTHING"
        : "DELETE FROM stop_votes WHERE round_id = $1 AND team_id = $2",
      [round.id, teamId]
    )
    await endIfAllAreDone(db, game.id, round.id)
    return { ok: true }
  },

  async nextRound(db, input, teamId) {
    const game = await hostedGame(db, teamId, "scoring")
    const round = await currentRound(db, game)
    // A second tap must not skip a round.
    if (round.id !== input.roundId) throw new Refusal("moved-on")
    const { rows } = await db.query<{ rounds: number; categories: number }>(
      "SELECT rounds, cardinality(categories) AS categories FROM games WHERE id = $1",
      [game.id]
    )
    if (round.scoring_index < rows[0]!.categories) throw new Refusal("moved-on")
    if (round.number < rows[0]!.rounds) {
      await beginRound(db, game, round.number + 1)
    } else {
      await db.query("UPDATE games SET state = 'ended' WHERE id = $1", [game.id])
    }
    return { ok: true }
  },
}
