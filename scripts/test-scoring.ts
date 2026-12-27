#!/usr/bin/env node
// Checks scoring against the running local game: points, objections, votes,
// same answers, totals, and taking over from a host who is gone.
import { check, refused, report, send } from "./client.ts"
import { act, begin, CATEGORIES, cleanUp, finish, game, next, nextCategory, save, see, sql, vote, wait, type Team } from "./playing.ts"

const [CITY, FOOD, ANIMAL] = CATEGORIES as [string, string, string]
const on = (name: string) => (team: Team, roundId: string, category: string, teamId: string) =>
  act(team, name, "(roundId: $r, category: $c, teamId: $t)", { r: roundId, c: category, t: teamId }, "($r: String!, $c: String!, $t: String!)")
const object = on("objectTo")
const split = on("splitAnswers")
const merge = (team: Team, roundId: string, category: string, a: Team, b: Team) =>
  act(team, "mergeAnswers", "(roundId: $r, category: $c, teamId: $a, withTeamId: $b)",
    { r: roundId, c: category, a: a.id, b: b.id }, "($r: String!, $c: String!, $a: String!, $b: String!)")
const closeVote = (team: Team, id: string) =>
  act(team, "closeVote", "(objectionId: $id)", { id }, "($id: String!)")
const voteOn = (team: Team, id: string, reject: boolean) =>
  act(team, "voteOn", "(objectionId: $id, reject: $reject)", { id, reject }, "($id: String!, $reject: Boolean!)")

/** The points of each team in one category, in the order the teams joined. */
async function points(teams: Team[], category: string) {
  const { round } = await see(teams[0]!)
  return teams.map((team) => round.answers.find((item: any) => item.team_id === team.id && item.category === category)?.points ?? 0).join()
}
const lastObjection = async (team: Team, category: string) =>
  (await see(team)).round.objections.find((item: any) => item.category === category)

/** Goes to scoring with these answers. «*» stands for the drawn letter. */
async function scoring(count: number, answers: Record<string, string>[], rounds = 1) {
  const teams = await game(count, rounds)
  await act(teams[0]!, "startGame")
  const { round } = await begin(teams[0]!)
  await write(teams, round, answers)
  return { teams, round }
}
async function write(teams: Team[], round: any, answers: Record<string, string>[]) {
  await Promise.all(teams.map((team, i) =>
    save(team, round.id, Object.fromEntries(Object.entries(answers[i] ?? {}).map(([key, text]) => [key, text.replace("*", round.letter)])))))
  await Promise.all(teams.map((team) => vote(team, round.id)))
}

async function fourTeams() {
  const { teams, round } = await scoring(4, [
    { [CITY]: "*ست", [FOOD]: "*ان", [ANIMAL]: "*یک" },
    { [CITY]: "* سـت", [FOOD]: "*ان قرمز", [ANIMAL]: "*دو" },
    { [CITY]: "*وان", [FOOD]: "ژژژ" },
    { [CITY]: "" },
  ], 2)
  const [host, b, c, d] = teams as [Team, Team, Team, Team]
  check("5 for the same word, 10 for a unique one, 0 for a blank", (await points(teams, CITY)) === "5,5,10,0", await points(teams, CITY))
  check("a word that breaks the rule gets 0 by itself", (await points(teams, FOOD)) === "10,10,0,0", await points(teams, FOOD))

  let reply = await object(b, round.id, CITY, host.id)
  check("no objecting to your own word, also as another team's", refused(reply, "own-answer"), reply)
  reply = await object(b, round.id, FOOD, host.id)
  check("only the category on the screen can be judged", refused(reply, "moved-on"), reply)
  reply = await object(host, round.id, CITY, d.id)
  check("no objecting to a blank", refused(reply, "moved-on"), reply)

  // Both teams that wrote the word are judged together; c and d vote.
  await object(c, round.id, CITY, host.id)
  let objection = await lastObjection(d, CITY)
  check("teams with the same word are judged together", objection.team_ids.length === 2 && objection.rejected === null, objection)
  reply = await voteOn(b, objection.id, false)
  check("they can't vote on it", refused(reply, "own-answer"), reply)
  reply = await nextCategory(host, round.id, CITY)
  check("the host can't move on during a vote", refused(reply, "voting"), reply)
  await voteOn(d, objection.id, true)
  check("rejecting one word raises the other from 10 to 20", (await points(teams, CITY)) === "0,0,20,0", await points(teams, CITY))
  reply = await voteOn(d, objection.id, false)
  check("a closed vote stays closed", refused(reply, "vote-over"), reply)
  reply = await object(d, round.id, CITY, host.id)
  check("a rejected word can't be judged again", refused(reply, "moved-on"), reply)

  reply = await nextCategory(b, round.id, CITY)
  check("only the host moves on", refused(reply, "host-only"), reply)
  await Promise.all([nextCategory(host, round.id, CITY), nextCategory(host, round.id, CITY)])
  check("a double tap doesn't skip a category", (await see(b)).round.scoring_index === 1)

  // Same answers, written differently
  reply = await merge(b, round.id, FOOD, host, b)
  check("only the host marks answers as the same", refused(reply, "host-only"), reply)
  await merge(host, round.id, FOOD, b, host)
  check("marked as the same: 10 becomes 5", (await points(teams, FOOD)) === "5,5,0,0", await points(teams, FOOD))
  await split(host, round.id, FOOD, host.id)
  check("and can be undone", (await points(teams, FOOD)) === "10,10,0,0", await points(teams, FOOD))
  await nextCategory(host, round.id, FOOD)

  // A tie, then two objections at once
  await Promise.all([object(b, round.id, ANIMAL, host.id), object(c, round.id, ANIMAL, host.id)])
  const { objections } = (await see(b)).round
  check("two objections at the same moment become one vote", objections.filter((item: any) => item.category === ANIMAL).length === 1, objections)
  objection = await lastObjection(b, ANIMAL)
  const already = objection.votes[0].team_id
  const [x, y] = [b, c, d].filter((team) => team.id !== already) as [Team, Team]
  await voteOn(x, objection.id, false)
  objection = await lastObjection(b, ANIMAL)
  check("nothing is decided before the last vote", objection.rejected === null, objection)
  await voteOn(y, objection.id, false)
  objection = await lastObjection(b, ANIMAL)
  check("accepted when most are in favour", objection.rejected === false, objection)
  reply = await object(d, round.id, ANIMAL, host.id)
  check("an accepted word can't be judged again", refused(reply, "already-judged"), reply)
  await nextCategory(host, round.id, ANIMAL)
  let now = await see(d)
  check("totals after the round", now.teams.map((team: any) => team.score).join() === "20,20,20,0", now.teams)

  // Totals add up over rounds
  await next(host, round.id)
  const second = await begin(host, "last")
  await write(teams, second.round, [{ [CITY]: "کتا*" }])
  for (const category of CATEGORIES) await nextCategory(host, second.round.id, category)
  now = await see(d)
  check("the next round adds to them, with 20 for the only answer", now.teams.map((team: any) => team.score).join() === "40,20,20,0", now.teams)
}

async function twoTeams() {
  const { teams, round } = await scoring(2, [{ [CITY]: "*ست", [FOOD]: "*ان" }, { [CITY]: "*وان", [FOOD]: "*ان" }])
  const [host, guest] = teams as [Team, Team]
  await object(guest, round.id, CITY, host.id)
  let objection = await lastObjection(host, CITY)
  check("with two teams, one objection isn't enough", objection.rejected === null, objection)
  await voteOn(host, objection.id, true)
  check("it needs both", (await points(teams, CITY)) === "0,20", await points(teams, CITY))
  await object(host, round.id, CITY, guest.id)
  objection = (await see(host)).round.objections.find((item: any) => item.team_ids[0] === guest.id)
  await voteOn(guest, objection.id, false)
  check("a tie is accepted", (await points(teams, CITY)) === "0,20", await points(teams, CITY))
  await nextCategory(host, round.id, CITY)
  const reply = await object(guest, round.id, FOOD, host.id)
  check("when all wrote the same, nobody can object", refused(reply, "own-answer"), reply)
}

async function silence() {
  const { teams, round } = await scoring(4, [{ [CITY]: "*ست" }, { [CITY]: "*وان" }])
  const [host, b, c] = teams as [Team, Team, Team]
  await object(b, round.id, CITY, host.id)
  const { id } = await lastObjection(host, CITY)
  let reply = await closeVote(b, id)
  check("only the host can finish a vote without the others", refused(reply, "host-only"), reply)
  await closeVote(host, id)
  check("then missing votes count in favour", (await lastObjection(c, CITY)).rejected === false)
  reply = await closeVote(host, id)
  check("and the vote is over", refused(reply, "vote-over"), reply)
  // The host's phone goes silent meanwhile
  sql(`UPDATE games SET host_seen_at = now() - interval '1 minute' WHERE host_team_id = '${host.id}'`)
  await wait(2500)
  const now = await see(c)
  check("a silent host is noticed", now.host_away === true, now)
  await Promise.all([send("mutation { takeOver { ok } }", {}, b.token), send("mutation { takeOver { ok } }", {}, c.token)])
  const after = await see(c)
  check("one other team takes over", [b.id, c.id].includes(after.host_team_id) && !after.host_away, after)
  const newHost = after.host_team_id === b.id ? b : c
  check("and can move the game on", (await nextCategory(newHost, round.id, CITY)).data)
  await send("mutation { hostIsHere { ok } }", {}, host.token)
  check("the old host doesn't get it back by returning", (await see(c)).host_team_id === newHost.id)
}

try {
  await Promise.all([fourTeams(), twoTeams(), silence()])
} finally {
  cleanUp()
}
report()
