import type { Db } from "./db.ts"
import type { Mode } from "./rules.ts"

/** A refusal the app explains to the player. The texts are in app/src/api.ts. */
export class Refusal extends Error {}

export type State = "lobby" | "picking" | "writing" | "scoring" | "ended"
export type Game = {
  id: string
  state: State
  host_team_id: string | null
}

/** The team's own game, locked so that changes to it happen one at a time. */
export async function ownGame(db: Db, teamId: string | undefined): Promise<Game> {
  const { rows } = await db.query<Game>(
    `SELECT id, state, host_team_id FROM games
     WHERE id = (SELECT game_id FROM teams WHERE id = $1) FOR UPDATE`,
    [teamId]
  )
  // Asked again after the lock: the team may have been removed meanwhile.
  const still = await db.query("SELECT 1 FROM teams WHERE id = $1", [teamId])
  if (!rows[0] || !still.rowCount) throw new Refusal("not-in-game")
  return rows[0]
}

/** The same, for things only the host may do, and only at one stage. */
export async function hostedGame(
  db: Db,
  teamId: string | undefined,
  state: State
): Promise<Game> {
  const game = await ownGame(db, teamId)
  if (game.host_team_id !== teamId) throw new Refusal("host-only")
  if (game.state !== state) {
    throw new Refusal(state === "lobby" ? "started" : "moved-on")
  }
  return game
}

// Phones send what was still being typed when a round stops. Later is too late.
const GRACE_SECONDS = 2

export type Round = {
  id: string
  number: number
  mode: Mode | null
  letter: string | null
  scoring_index: number
  just_ended: boolean
}

/** The latest round. The game must be locked by the caller. */
export async function currentRound(db: Db, game: Game): Promise<Round> {
  const { rows } = await db.query<Round>(
    `SELECT id, number, mode, letter, scoring_index, coalesce(
       ended_at > clock_timestamp() - make_interval(secs => $2), false) AS just_ended
     FROM rounds WHERE game_id = $1 ORDER BY number DESC LIMIT 1`,
    [game.id, GRACE_SECONDS]
  )
  if (!rows[0]) throw new Refusal("moved-on")
  return rows[0]
}

export type Input = Record<string, unknown>
export type Action = (db: Db, input: Input, teamId?: string) => Promise<object>

export async function teamIds(db: Db, gameId: string): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM teams WHERE game_id = $1",
    [gameId]
  )
  return rows.map((row) => row.id)
}
