// What the tests of a running game share.
import { execFileSync } from "node:child_process"
import type { Mode } from "../server/src/rules.ts"
import { create, join, send } from "./client.ts"

export const CATEGORIES = ["شهر", "غذا", "حیوان"]
export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
/** Changes the database directly, for what can't be waited for in a test. */
export const sql = (text: string) =>
  execFileSync(
    "docker",
    ["compose", "exec", "-T", "postgres", "psql", "-U", "postgres", "-qtAc", text],
    { cwd: new URL("..", import.meta.url), encoding: "utf8" }
  ).trim()

export type Team = { id: string; token: string }
export const act = (team: Team, name: string, args = "", variables = {}, types = "") =>
  send(`mutation${types} { ${name}${args} { ok } }`, variables, team.token)
export const pickMode = (team: Team, mode: string) =>
  act(team, "pickMode", "(mode: $mode)", { mode }, "($mode: String!)")
const write = (name: "saveAnswers" | "finishRound") =>
  (team: Team, roundId: string, texts: Record<string, string>) =>
    act(team, name, "(roundId: $roundId, answers: $answers)",
      { roundId, answers: Object.entries(texts).map(([category, text]) => ({ category, text })) },
      "($roundId: String!, $answers: [AnswerInput!]!)")
export const save = write("saveAnswers")
export const finish = write("finishRound")
export const vote = (team: Team, roundId: string, agree = true) =>
  act(team, "voteToStop", "(roundId: $roundId, agree: $agree)", { roundId, agree }, "($roundId: String!, $agree: Boolean!)")
export const next = (team: Team, roundId: string) =>
  act(team, "nextRound", "(roundId: $roundId)", { roundId }, "($roundId: String!)")
export const see = async (team: Team) => {
  const { data } = await send(
    `{ games { state round_list(order_by: { number: desc }) {
      id number mode letter drawn_at starts_at ends_at ended_at ended_by finished_team_id scoring_index
      answers { team_id category text points } stop_votes { team_id } finishes { team_id }
      objections { id category team_ids rejected votes { team_id reject } } }
      host_team_id host_away teams(order_by: { created_at: asc }) { id score } } }`, {}, team.token)
  return { ...data.games[0], round: data.games[0].round_list[0], rounds: data.games[0].round_list }
}

export const games: string[] = []
export async function game(teamCount = 3, rounds = 3, buffer = 30) {
  const made = (await create("تیم ۱")).data.createGame
  games.push(made.code)
  const teams: Team[] = [{ id: made.teamId, token: made.token }]
  for (let i = 2; i <= teamCount; i++) {
    const { teamId, token } = (await join(made.code, `تیم ${i}`)).data.joinGame
    teams.push({ id: teamId, token })
  }
  await act(teams[0]!, "updateSettings", "(categories: $c, rounds: $r, timeLimitMinutes: 5, bufferSeconds: $b)",
    { c: CATEGORIES, r: rounds, b: buffer }, "($c: [String!]!, $r: Int!, $b: Int!)")
  return teams
}
/** Takes a game to writing, and gives an answer that fits the drawn letter. */
export async function begin(host: Team, mode: Mode = "first") {
  await pickMode(host, mode)
  await act(host, "drawLetter")
  await act(host, "startRound")
  const { round } = await see(host)
  const good = { first: round.letter + "ست", second: "م" + round.letter + "ن", last: "کتا" + round.letter }[mode]
  return { round, good, all: Object.fromEntries(CATEGORIES.map((name) => [name, good])) }
}

export const skipScoring = async (host: Team, roundId: string) => {
  for (const category of CATEGORIES) await nextCategory(host, roundId, category)
}
export const nextCategory = (team: Team, roundId: string, category: string) =>
  act(team, "nextCategory", "(roundId: $roundId, category: $category)", { roundId, category }, "($roundId: String!, $category: String!)")
export const cleanUp = () =>
  sql(`DELETE FROM games WHERE join_code IN (${games.map((code) => `'${code}'`).join()})`)
