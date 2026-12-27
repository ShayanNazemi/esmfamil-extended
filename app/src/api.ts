import { setServerTime } from "./clock"
import type { Mode } from "./rules"

const HTTP_URL =
  import.meta.env.VITE_API_URL ?? `${location.origin}/v1/graphql`
export const WS_URL = HTTP_URL.replace(/^http/, "ws")

export type Team = { id: string; name: string; score: number }
export type Settings = {
  categories: string[]
  rounds: number
  timeLimitMinutes: number
  /** How long the others may go on once a team has finished */
  bufferSeconds: number
}
export type Answer = {
  teamId: string
  category: string
  text: string
  points: number
  matchKey: string | null
}
export type Objection = {
  id: string
  category: string
  /** Everyone who gave this answer */
  teamIds: string[]
  byTeamId: string
  /** Null while the vote is open */
  rejected: boolean | null
  votes: { teamId: string; reject: boolean }[]
}
export type Round = {
  id: string
  number: number
  mode: Mode | null
  letter: string | null
  /** Moments, in milliseconds on the server's clock */
  drawnAt: number | null
  startsAt: number | null
  endsAt: number | null
  endedBy: "finished" | "agreed" | "time" | null
  finishedTeamId: string | null
  /** Only this team's own, until the round has ended */
  answers: Answer[]
  stopVotes: string[]
  /** Teams that have finished */
  finishes: string[]
  /** The category being scored. Past the last one, the round is settled. */
  scoringIndex: number
  objections: Objection[]
}
export type Game = {
  id: string
  code: string
  state: "lobby" | "picking" | "writing" | "scoring" | "ended"
  hostId: string | null
  hostAway: boolean
  settings: Settings
  teams: Team[]
  /** The latest one. None in the lobby. */
  round: Round | null
}
export type Entry = {
  status: "member" | "open" | "missing" | "started" | "full"
  code: string
  teamId: string | null
  token: string | null
  serverTime: number
}

const PROBLEMS: Record<string, string> = {
  "name-empty": "اسم تیم را بنویسید.",
  "name-long": "اسم تیم حداکثر ۲۰ حرف باشد.",
  "name-taken": "تیم دیگری این اسم را برداشته. یک اسم دیگر بنویسید.",
  "host-only": "فقط میزبان می‌تواند این کار را بکند.",
  "team-gone": "این تیم دیگر در بازی نیست.",
  "not-in-game": "تیم شما دیگر در این بازی نیست.",
  "too-few-teams": "برای شروع، دست‌کم دو تیم لازم است.",
  "host-back": "میزبان برگشته است.",
  voting: "اول رأی‌گیری باید تمام شود.",
  "vote-over": "این رأی‌گیری تمام شده است.",
  "own-answer": "درباره‌ی جواب خودتان نمی‌توانید رأی بدهید.",
  "already-judged": "درباره‌ی این جواب یک بار رأی گرفته شده است.",
  incomplete: "هنوز همه‌ی دسته‌ها درست پر نشده‌اند.",
  "round-over": "این دور تمام شده است.",
  "moved-on": "بازی از این مرحله گذشته است.",
  started: "بازی شروع شده و این کار دیگر ممکن نیست.",
  offline: "به سرور وصل نشدیم. اینترنت را بررسی کنید و دوباره بزنید.",
}

/** An error whose message can be shown to the player as it is. */
export class Problem extends Error {
  constructor(readonly code: string) {
    super(PROBLEMS[code] ?? "انجام نشد. دوباره امتحان کنید.")
  }
}

let token: string | null = null
export const setToken = (value: string | null) => {
  token = value
}
export const getToken = () => token

async function send<T>(
  query: string,
  variables: object,
  asTeam: boolean
): Promise<T> {
  let reply
  try {
    const response = await fetch(HTTP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(asTeam && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(10_000),
      keepalive: true, // finishes even if the page is being closed
    })
    reply = await response.json()
  } catch {
    throw new Problem("offline")
  }
  if (reply.errors) {
    throw new Problem(reply.errors[0]?.extensions?.code ?? "unexpected")
  }
  return reply.data
}

const ENTRY = "status code teamId token serverTime"

export const createGame = (teamName: string, secret: string) =>
  send<{ createGame: Entry }>(
    `mutation CreateGame($teamName: String!, $secret: String!) {
      createGame(teamName: $teamName, secret: $secret) { ${ENTRY} }
    }`,
    { teamName, secret },
    false
  ).then((data) => data.createGame)

export const openGame = (code: string, secret: string) => {
  const askedAt = Date.now()
  return send<{ openGame: Entry }>(
    `mutation OpenGame($code: String!, $secret: String!) {
      openGame(code: $code, secret: $secret) { ${ENTRY} }
    }`,
    { code, secret },
    false
  ).then(({ openGame }) => {
    setServerTime(openGame.serverTime, askedAt)
    return openGame
  })
}

export const joinGame = (code: string, teamName: string, secret: string) =>
  send<{ joinGame: Entry }>(
    `mutation JoinGame($code: String!, $teamName: String!, $secret: String!) {
      joinGame(code: $code, teamName: $teamName, secret: $secret) { ${ENTRY} }
    }`,
    { code, teamName, secret },
    false
  ).then((data) => data.joinGame)

export const updateSettings = (settings: Settings) =>
  send(
    `mutation UpdateSettings($categories: [String!]!, $rounds: Int!, $timeLimitMinutes: Int!, $bufferSeconds: Int!) {
      updateSettings(categories: $categories, rounds: $rounds, timeLimitMinutes: $timeLimitMinutes, bufferSeconds: $bufferSeconds) { ok }
    }`,
    settings,
    true
  )

export const renameTeam = (teamName: string) =>
  send(
    `mutation RenameTeam($teamName: String!) { renameTeam(teamName: $teamName) { ok } }`,
    { teamName },
    true
  )

export const makeHost = (teamId: string) =>
  send(
    `mutation MakeHost($teamId: String!) { makeHost(teamId: $teamId) { ok } }`,
    { teamId },
    true
  )

export const removeTeam = (teamId: string) =>
  send(
    `mutation RemoveTeam($teamId: String!) { removeTeam(teamId: $teamId) { ok } }`,
    { teamId },
    true
  )

export const leaveGame = () =>
  send(`mutation LeaveGame { leaveGame { ok } }`, {}, true)

const act = (name: string) => () =>
  send(`mutation { ${name} { ok } }`, {}, true)

export const startGame = act("startGame")
export const drawLetter = act("drawLetter")
export const startRound = act("startRound")
export const hostIsHere = act("hostIsHere")
export const takeOver = act("takeOver")

export const pickMode = (mode: Mode) =>
  send(
    `mutation PickMode($mode: String!) { pickMode(mode: $mode) { ok } }`,
    { mode },
    true
  )

export type Written = { category: string; text: string }[]

export const saveAnswers = (roundId: string, answers: Written) =>
  send(
    `mutation SaveAnswers($roundId: String!, $answers: [AnswerInput!]!) {
      saveAnswers(roundId: $roundId, answers: $answers) { ok }
    }`,
    { roundId, answers },
    true
  )

export const finishRound = (roundId: string, answers: Written) =>
  send(
    `mutation FinishRound($roundId: String!, $answers: [AnswerInput!]!) {
      finishRound(roundId: $roundId, answers: $answers) { ok }
    }`,
    { roundId, answers },
    true
  )

export const voteToStop = (roundId: string, agree: boolean) =>
  send(
    `mutation VoteToStop($roundId: String!, $agree: Boolean!) {
      voteToStop(roundId: $roundId, agree: $agree) { ok }
    }`,
    { roundId, agree },
    true
  )

export const nextRound = (roundId: string) =>
  send(
    `mutation NextRound($roundId: String!) { nextRound(roundId: $roundId) { ok } }`,
    { roundId },
    true
  )

export const nextCategory = (roundId: string, category: string) =>
  send(
    `mutation NextCategory($roundId: String!, $category: String!) {
      nextCategory(roundId: $roundId, category: $category) { ok }
    }`,
    { roundId, category },
    true
  )

export const objectTo = (roundId: string, category: string, teamId: string) =>
  send(
    `mutation ObjectTo($roundId: String!, $category: String!, $teamId: String!) {
      objectTo(roundId: $roundId, category: $category, teamId: $teamId) { ok }
    }`,
    { roundId, category, teamId },
    true
  )

export const voteOn = (objectionId: string, reject: boolean) =>
  send(
    `mutation VoteOn($objectionId: String!, $reject: Boolean!) {
      voteOn(objectionId: $objectionId, reject: $reject) { ok }
    }`,
    { objectionId, reject },
    true
  )

export const closeVote = (objectionId: string) =>
  send(
    `mutation CloseVote($objectionId: String!) { closeVote(objectionId: $objectionId) { ok } }`,
    { objectionId },
    true
  )

export const mergeAnswers = (
  roundId: string,
  category: string,
  teamId: string,
  withTeamId: string
) =>
  send(
    `mutation MergeAnswers($roundId: String!, $category: String!, $teamId: String!, $withTeamId: String!) {
      mergeAnswers(roundId: $roundId, category: $category, teamId: $teamId, withTeamId: $withTeamId) { ok }
    }`,
    { roundId, category, teamId, withTeamId },
    true
  )

export const splitAnswers = (roundId: string, category: string, teamId: string) =>
  send(
    `mutation SplitAnswers($roundId: String!, $category: String!, $teamId: String!) {
      splitAnswers(roundId: $roundId, category: $category, teamId: $teamId) { ok }
    }`,
    { roundId, category, teamId },
    true
  )

export type BestWord = { teamId: string; text: string; mode: Mode }

/** Every 20-point answer of the game, for the last page. */
export const bestWords = () =>
  send<{ answers: { team_id: string; text: string; round: { mode: Mode } }[] }>(
    `query BestWords {
      answers(where: { points: { _eq: 20 } }) { team_id text round { mode } }
    }`,
    {},
    true
  ).then(({ answers }) =>
    answers.map(
      ({ team_id, text, round }): BestWord => ({
        teamId: team_id,
        text,
        mode: round.mode,
      })
    )
  )

// A team can only see its own game, so no filter is needed.
export const GAME_SUBSCRIPTION = `subscription CurrentGame {
  games {
    id join_code state host_team_id host_away categories rounds time_limit_minutes buffer_seconds
    teams(order_by: { created_at: asc }) { id name score }
    round_list(order_by: { number: desc }, limit: 1) {
      id number mode letter drawn_at starts_at ends_at ended_by finished_team_id scoring_index
      answers { team_id category text points match_key }
      stop_votes { team_id }
      finishes { team_id }
      objections { id category team_ids by_team_id rejected votes { team_id reject } }
    }
  }
}`

export type GameRow = {
  id: string
  join_code: string
  state: Game["state"]
  host_team_id: string | null
  host_away: boolean
  categories: string[]
  rounds: number
  time_limit_minutes: number
  buffer_seconds: number
  teams: Team[]
  round_list: {
    id: string
    number: number
    mode: Mode | null
    letter: string | null
    drawn_at: string | null
    starts_at: string | null
    ends_at: string | null
    ended_by: Round["endedBy"]
    finished_team_id: string | null
    scoring_index: number
    answers: {
      team_id: string
      category: string
      text: string
      points: number
      match_key: string | null
    }[]
    stop_votes: { team_id: string }[]
    finishes: { team_id: string }[]
    objections: {
      id: string
      category: string
      team_ids: string[]
      by_team_id: string
      rejected: boolean | null
      votes: { team_id: string; reject: boolean }[]
    }[]
  }[]
}

const moment = (value: string | null) => (value ? Date.parse(value) : null)

const toRound = (row: GameRow["round_list"][number]): Round => ({
  id: row.id,
  number: row.number,
  mode: row.mode,
  letter: row.letter,
  drawnAt: moment(row.drawn_at),
  startsAt: moment(row.starts_at),
  endsAt: moment(row.ends_at),
  endedBy: row.ended_by,
  finishedTeamId: row.finished_team_id,
  scoringIndex: row.scoring_index,
  answers: row.answers.map((answer) => ({
    teamId: answer.team_id,
    category: answer.category,
    text: answer.text,
    points: answer.points,
    matchKey: answer.match_key,
  })),
  stopVotes: row.stop_votes.map((vote) => vote.team_id),
  finishes: row.finishes.map((finish) => finish.team_id),
  objections: row.objections.map((objection) => ({
    id: objection.id,
    category: objection.category,
    teamIds: objection.team_ids,
    byTeamId: objection.by_team_id,
    rejected: objection.rejected,
    votes: objection.votes.map((vote) => ({
      teamId: vote.team_id,
      reject: vote.reject,
    })),
  })),
})

export const toGame = (row: GameRow): Game => ({
  id: row.id,
  code: row.join_code,
  state: row.state,
  hostId: row.host_team_id,
  hostAway: row.host_away,
  settings: {
    categories: row.categories,
    rounds: row.rounds,
    timeLimitMinutes: row.time_limit_minutes,
    bufferSeconds: row.buffer_seconds,
  },
  teams: row.teams,
  round: row.round_list[0] ? toRound(row.round_list[0]) : null,
})
