import { randomInt } from "node:crypto"
import jwt from "jsonwebtoken"
import type { Db } from "./db.ts"
import { hostedGame, ownGame, Refusal, type Action, type Game } from "./game.ts"
import { compareKey, tidy } from "./rules.ts"

const MAX_TEAMS = 10
const MAX_NAME_LENGTH = 20
const MAX_CATEGORIES = 20
const MAX_CATEGORY_LENGTH = 25
const FIRST_CATEGORIES = [
  "اسم",
  "فامیل",
  "شهر",
  "کشور",
  "غذا",
  "حیوان",
  "شغل",
  "اشیا",
]

type Entry = {
  status: "member" | "open" | "missing" | "started" | "full"
  code: string
  teamId?: string
  token?: string
  /** Lets phones with a wrong clock count down correctly. */
  serverTime: number
}

// ---------- Checking what phones send

function checkSecret(secret: unknown): string {
  if (typeof secret !== "string" || !/^[0-9a-f]{32}$/.test(secret)) {
    throw new Refusal("bad-request")
  }
  return secret
}

function checkTeamName(value: unknown) {
  const name = tidy(String(value ?? ""))
  if (!name) throw new Refusal("name-empty")
  if ([...name].length > MAX_NAME_LENGTH) throw new Refusal("name-long")
  // A name made only of emoji has no letters to compare.
  return { name, key: compareKey(name) || name }
}

function checkWhole(value: unknown, min: number, max: number): number {
  if (!Number.isInteger(value) || Number(value) < min || Number(value) > max) {
    throw new Refusal("bad-request")
  }
  return Number(value)
}

function checkCategories(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Refusal("bad-request")
  const byKey = new Map<string, string>()
  for (const item of value) {
    const name = tidy(String(item))
    const key = compareKey(name)
    if (!key || [...name].length > MAX_CATEGORY_LENGTH) {
      throw new Refusal("bad-request")
    }
    if (!byKey.has(key)) byKey.set(key, name)
  }
  if (byKey.size < 1 || byKey.size > MAX_CATEGORIES) {
    throw new Refusal("bad-request")
  }
  return [...byKey.values()]
}

// ---------- Shared steps

function member(code: string, teamId: string): Entry {
  const token = jwt.sign(
    {
      "https://hasura.io/jwt/claims": {
        "x-hasura-allowed-roles": ["team"],
        "x-hasura-default-role": "team",
        "x-hasura-user-id": teamId,
      },
    },
    process.env.JWT_KEY!,
    { subject: teamId, expiresIn: "24h" }
  )
  return { status: "member", code, teamId, token, serverTime: Date.now() }
}

async function setHost(db: Db, gameId: string, teamId: string) {
  await db.query(
    `UPDATE games SET host_team_id = $2, host_away = false,
       host_seen_at = clock_timestamp() WHERE id = $1`,
    [gameId, teamId]
  )
}

async function otherTeam(db: Db, game: Game, teamId: unknown): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "SELECT id FROM teams WHERE game_id = $1 AND id::text = $2 AND id <> $3",
    [game.id, String(teamId), game.host_team_id]
  )
  if (!rows[0]) throw new Refusal("team-gone")
  return rows[0].id
}

async function addTeam(
  db: Db,
  gameId: string,
  secret: string,
  team: { name: string; key: string }
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO teams (game_id, secret, name, name_key, created_at)
     VALUES ($1, $2, $3, $4, clock_timestamp())
     ON CONFLICT (game_id, name_key) DO NOTHING RETURNING id`,
    [gameId, secret, team.name, team.key]
  )
  if (!rows[0]) throw new Refusal("name-taken")
  return rows[0].id
}

/** Finds the game by code, and whether this phone is in it or could join. */
async function lookUp(db: Db, code: string, secret: string) {
  const { rows } = await db.query<Game>(
    "SELECT id, state, host_team_id FROM games WHERE join_code = $1 FOR UPDATE",
    [code]
  )
  const game = rows[0]
  const serverTime = Date.now()
  if (!game) {
    const entry: Entry = { status: "missing", code, serverTime }
    return { entry }
  }

  const teams = await db.query<{ id: string; mine: boolean }>(
    "SELECT id, secret = $2 AS mine FROM teams WHERE game_id = $1",
    [game.id, secret]
  )
  const mine = teams.rows.find((team) => team.mine)
  const entry: Entry = mine
    ? member(code, mine.id)
    : {
        code,
        serverTime,
        status:
          game.state !== "lobby"
            ? "started"
            : teams.rows.length >= MAX_TEAMS
              ? "full"
              : "open",
      }
  return { game, entry }
}

// ---------- The actions

export const lobbyActions: Record<string, Action> = {
  async createGame(db, input) {
    const secret = checkSecret(input.secret)
    const team = checkTeamName(input.teamName)
    for (let attempt = 0; attempt < 50; attempt++) {
      const code = String(randomInt(10_000, 100_000))
      const { rows } = await db.query<{ id: string }>(
        `INSERT INTO games (join_code, categories) VALUES ($1, $2)
         ON CONFLICT (join_code) DO NOTHING RETURNING id`,
        [code, FIRST_CATEGORIES]
      )
      if (!rows[0]) continue // the code is in use
      const teamId = await addTeam(db, rows[0].id, secret, team)
      await db.query("UPDATE games SET host_team_id = $2 WHERE id = $1", [
        rows[0].id,
        teamId,
      ])
      return member(code, teamId)
    }
    throw new Error("No free game code found")
  },

  /** Says whether this phone is in the game, and logs it back in if so. */
  async openGame(db, input) {
    const { entry } = await lookUp(
      db,
      String(input.code),
      checkSecret(input.secret)
    )
    return entry
  },

  async joinGame(db, input) {
    const secret = checkSecret(input.secret)
    const team = checkTeamName(input.teamName)
    const { game, entry } = await lookUp(db, String(input.code), secret)
    if (!game || entry.status !== "open") return entry
    return member(entry.code, await addTeam(db, game.id, secret, team))
  },

  async updateSettings(db, input, teamId) {
    const game = await hostedGame(db, teamId, "lobby")
    await db.query(
      `UPDATE games SET categories = $2, rounds = $3,
         time_limit_minutes = $4, buffer_seconds = $5 WHERE id = $1`,
      [
        game.id,
        checkCategories(input.categories),
        checkWhole(input.rounds, 1, 20),
        checkWhole(input.timeLimitMinutes, 5, 60),
        checkWhole(input.bufferSeconds, 0, 120),
      ]
    )
    return { ok: true }
  },

  async renameTeam(db, input, teamId) {
    const team = checkTeamName(input.teamName)
    const game = await ownGame(db, teamId)
    if (game.state !== "lobby") throw new Refusal("started")
    const { rowCount } = await db.query(
      `UPDATE teams SET name = $2, name_key = $3 WHERE id = $1 AND NOT EXISTS
         (SELECT 1 FROM teams WHERE game_id = $4 AND name_key = $3 AND id <> $1)`,
      [teamId, team.name, team.key, game.id]
    )
    if (!rowCount) throw new Refusal("name-taken")
    return { ok: true }
  },

  async makeHost(db, input, teamId) {
    const game = await hostedGame(db, teamId, "lobby")
    await setHost(db, game.id, await otherTeam(db, game, input.teamId))
    return { ok: true }
  },

  async removeTeam(db, input, teamId) {
    const game = await hostedGame(db, teamId, "lobby")
    await db.query("DELETE FROM teams WHERE id = $1", [
      await otherTeam(db, game, input.teamId),
    ])
    return { ok: true }
  },

  /** If the host leaves, the team that joined next takes over. */
  async leaveGame(db, _input, teamId) {
    const game = await ownGame(db, teamId)
    if (game.state !== "lobby") throw new Refusal("started")
    await db.query("DELETE FROM teams WHERE id = $1", [teamId])
    const { rows } = await db.query<{ id: string }>(
      "SELECT id FROM teams WHERE game_id = $1 ORDER BY created_at LIMIT 1",
      [game.id]
    )
    if (!rows[0]) {
      await db.query("DELETE FROM games WHERE id = $1", [game.id])
    } else if (game.host_team_id === teamId) {
      await setHost(db, game.id, rows[0].id)
    }
    return { ok: true }
  },

  /** The host's phone says this every few seconds. See clock.ts. */
  async hostIsHere(db, _input, teamId) {
    await db.query(
      `UPDATE games SET host_seen_at = clock_timestamp(), host_away = false
       WHERE host_team_id = $1`,
      [teamId]
    )
    return { ok: true }
  },

  /** Any team may become the host, but only while the host is away. */
  async takeOver(db, _input, teamId) {
    const game = await ownGame(db, teamId)
    const { rowCount } = await db.query(
      "SELECT 1 FROM games WHERE id = $1 AND host_away",
      [game.id]
    )
    if (!rowCount) throw new Refusal("host-back")
    await setHost(db, game.id, teamId!)
    return { ok: true }
  },
}
