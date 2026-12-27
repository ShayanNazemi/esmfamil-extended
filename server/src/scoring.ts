import type { Db } from "./db.ts"
import {
  currentRound,
  hostedGame,
  ownGame,
  Refusal,
  teamIds,
  type Action,
  type Game,
  type Input,
  type Round,
} from "./game.ts"
import { pointsFor, verdict } from "./points.ts"
import { answerKey, faultIn, votersOn, type Mode } from "./rules.ts"

type Answer = {
  team_id: string
  category: string
  key: string
  accepted: boolean
}

/** A round's answers, and whether each one counts as things stand. */
async function judgedAnswers(db: Db, roundId: string): Promise<Answer[]> {
  const { rows } = await db.query<{
    team_id: string
    category: string
    text: string
    match_key: string | null
    mode: Mode
    letter: string
    rejected: boolean
  }>(
    `SELECT answers.team_id, answers.category, answers.text, answers.match_key,
       rounds.mode, rounds.letter, EXISTS (
         SELECT 1 FROM objections WHERE objections.round_id = rounds.id
           AND objections.category = answers.category AND objections.rejected
           AND answers.team_id = ANY (objections.team_ids)) AS rejected
     FROM answers JOIN rounds ON rounds.id = answers.round_id
     WHERE rounds.id = $1`,
    [roundId]
  )
  return rows.map((row) => ({
    team_id: row.team_id,
    category: row.category,
    key: answerKey(row.text, row.match_key),
    accepted: !row.rejected && !faultIn(row.text, row.mode, row.letter),
  }))
}

/** Works the points out from the start, after anything that can change them. */
export async function rescore(db: Db, roundId: string) {
  const byCategory = Map.groupBy(
    await judgedAnswers(db, roundId),
    (answer) => answer.category
  )
  for (const [category, answers] of byCategory) {
    await db.query(
      `UPDATE answers SET points = new.points
       FROM unnest($3::uuid[], $4::int[]) AS new (team_id, points)
       WHERE round_id = $1 AND category = $2 AND answers.team_id = new.team_id`,
      [
        roundId,
        category,
        answers.map((answer) => answer.team_id),
        pointsFor(answers),
      ]
    )
  }
}

/** Makes sure a request is about the category that's on the screens now. */
async function currentCategory(db: Db, game: Game, input: Input) {
  const round = await currentRound(db, game)
  const { rows } = await db.query<{ categories: string[] }>(
    "SELECT categories FROM games WHERE id = $1",
    [game.id]
  )
  const { categories } = rows[0]!
  const category = categories[round.scoring_index]
  if (
    game.state !== "scoring" ||
    round.id !== input.roundId ||
    category === undefined ||
    category !== input.category
  ) {
    throw new Refusal("moved-on")
  }
  return { round, category, isLast: round.scoring_index === categories.length - 1 }
}

async function refuseDuringVote(db: Db, round: Round) {
  const { rowCount } = await db.query(
    "SELECT 1 FROM objections WHERE round_id = $1 AND rejected IS NULL",
    [round.id]
  )
  if (rowCount) throw new Refusal("voting")
}

/** The answer of a team, with everyone who gave the same one. */
async function sameAnswers(db: Db, round: Round, category: string, teamId: unknown) {
  const answers = (await judgedAnswers(db, round.id)).filter(
    (answer) => answer.category === category && answer.accepted
  )
  const chosen = answers.find((answer) => answer.team_id === teamId)
  if (!chosen) throw new Refusal("moved-on")
  return {
    key: chosen.key,
    teams: answers
      .filter((answer) => answer.key === chosen.key)
      .map((answer) => answer.team_id),
  }
}

type Objection = {
  id: string
  round_id: string
  team_ids: string[]
  rejected: boolean | null
}

/** An objection that is still being voted on, in this team's game. */
async function openObjection(db: Db, game: Game, objectionId: unknown) {
  const { rows } = await db.query<Objection>(
    `SELECT objections.id, round_id, team_ids, rejected
     FROM objections JOIN rounds ON rounds.id = objections.round_id
     WHERE objections.id::text = $1 AND rounds.game_id = $2`,
    [String(objectionId), game.id]
  )
  if (!rows[0] || rows[0].rejected !== null) throw new Refusal("vote-over")
  return rows[0]
}

/** Decides the vote if everyone has voted, or if the host closes it. */
async function settle(db: Db, game: Game, objection: Objection, isClosed = false) {
  const { rows: votes } = await db.query<{ reject: boolean }>(
    "SELECT reject FROM votes WHERE objection_id = $1",
    [objection.id]
  )
  const voters = votersOn(await teamIds(db, game.id), objection.team_ids)
  const rejected = verdict(voters.length, votes, isClosed)
  if (rejected === null) return
  await db.query("UPDATE objections SET rejected = $2 WHERE id = $1", [
    objection.id,
    rejected,
  ])
  if (rejected) await rescore(db, objection.round_id)
}

async function castVote(db: Db, objectionId: string, teamId: string, reject: boolean) {
  await db.query(
    `INSERT INTO votes (objection_id, team_id, reject) VALUES ($1, $2, $3)
     ON CONFLICT (objection_id, team_id) DO UPDATE SET reject = excluded.reject`,
    [objectionId, teamId, reject]
  )
}

export const scoringActions: Record<string, Action> = {
  /** Objecting is also a vote against. Each answer can be judged only once. */
  async objectTo(db, input, teamId) {
    const game = await ownGame(db, teamId)
    const { round, category } = await currentCategory(db, game, input)
    const { teams } = await sameAnswers(db, round, category, input.teamId)
    if (teams.includes(teamId!)) throw new Refusal("own-answer")
    const { rowCount: judged } = await db.query(
      `SELECT 1 FROM objections WHERE round_id = $1 AND category = $2
         AND team_ids && $3::uuid[]`,
      [round.id, category, teams]
    )
    if (judged) throw new Refusal("already-judged")
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO objections (round_id, category, team_ids, by_team_id)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [round.id, category, teams, teamId]
    )
    await castVote(db, rows[0]!.id, teamId!, true)
    return { ok: true }
  },

  async voteOn(db, input, teamId) {
    const game = await ownGame(db, teamId)
    const objection = await openObjection(db, game, input.objectionId)
    const voters = votersOn(await teamIds(db, game.id), objection.team_ids)
    if (!voters.includes(teamId!)) throw new Refusal("own-answer")
    await castVote(db, objection.id, teamId!, input.reject === true)
    await settle(db, game, objection)
    return { ok: true }
  },

  /** For when a team can't vote, such as after losing its phone. */
  async closeVote(db, input, teamId) {
    const game = await hostedGame(db, teamId, "scoring")
    const objection = await openObjection(db, game, input.objectionId)
    await settle(db, game, objection, true)
    return { ok: true }
  },

  /** The host says two answers are the same, such as «سیب» and «سیب قرمز». */
  async mergeAnswers(db, input, teamId) {
    const game = await hostedGame(db, teamId, "scoring")
    const { round, category } = await currentCategory(db, game, input)
    await refuseDuringVote(db, round)
    const one = await sameAnswers(db, round, category, input.teamId)
    const other = await sameAnswers(db, round, category, input.withTeamId)
    await db.query(
      `UPDATE answers SET match_key = $4 WHERE round_id = $1 AND category = $2
         AND team_id = ANY ($3::uuid[])`,
      [round.id, category, [...one.teams, ...other.teams], other.key]
    )
    await rescore(db, round.id)
    return { ok: true }
  },

  async splitAnswers(db, input, teamId) {
    const game = await hostedGame(db, teamId, "scoring")
    const { round, category } = await currentCategory(db, game, input)
    await refuseDuringVote(db, round)
    const { teams } = await sameAnswers(db, round, category, input.teamId)
    await db.query(
      `UPDATE answers SET match_key = NULL WHERE round_id = $1 AND category = $2
         AND team_id = ANY ($3::uuid[])`,
      [round.id, category, teams]
    )
    await rescore(db, round.id)
    return { ok: true }
  },

  /** After the last category, the round's points go into the teams' totals. */
  async nextCategory(db, input, teamId) {
    const game = await hostedGame(db, teamId, "scoring")
    const { round, isLast } = await currentCategory(db, game, input)
    await refuseDuringVote(db, round)
    await db.query(
      "UPDATE rounds SET scoring_index = scoring_index + 1 WHERE id = $1",
      [round.id]
    )
    if (isLast) {
      await db.query(
        `UPDATE teams SET score = (
           SELECT coalesce(sum(points), 0) FROM answers WHERE team_id = teams.id)
         WHERE game_id = $1`,
        [game.id]
      )
    }
    return { ok: true }
  },
}
