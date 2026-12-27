#!/usr/bin/env node
// Checks the rules of a round, against the running local game: drawing a
// letter, hidden answers, the buffer, and the ways a round can end.
import { execFileSync } from "node:child_process"
import { faultIn, LETTERS } from "../server/src/rules.ts"
import { check, join, refused, report, send } from "./client.ts"
import { act, begin, cleanUp, finish, game, games, next, pickMode, save, see, skipScoring, sql, vote, wait, type Team } from "./playing.ts"

async function drawing() {
  const alone = await game(1)
  let reply = await act(alone[0]!, "startGame")
  check("one team can't start", refused(reply, "too-few-teams"), reply)

  const [host, guest] = (await game()) as [Team, Team]
  reply = await act(guest, "startGame")
  check("only the host starts the game", refused(reply, "host-only"), reply)
  await Promise.all([act(host, "startGame"), act(host, "startGame")])
  let now = await see(guest)
  check("a double tap starts one round", now.state === "picking" && now.rounds.length === 1, now)
  reply = await join(games.at(-1)!, "دیرآمده")
  check("nobody joins after the start", reply.data?.joinGame.status === "started", reply)

  reply = await act(host, "drawLetter")
  check("no letter before a mode", refused(reply, "bad-request"), reply)
  reply = await pickMode(guest, "last")
  check("only the host picks the mode", refused(reply, "host-only"), reply)
  await pickMode(host, "second")
  reply = await act(host, "startRound")
  check("no start before a letter", refused(reply, "bad-request"), reply)
  reply = await act(guest, "drawLetter")
  check("only the host draws", refused(reply, "host-only"), reply)

  const drawn: string[] = []
  for (let i = 0; i < 12; i++) {
    await act(host, "drawLetter")
    drawn.push((await see(guest)).round.letter)
  }
  check("letters suit the mode", drawn.every((letter) => LETTERS.second.includes(letter)), drawn)
  check("drawing again always gives another letter", drawn.every((letter, i) => letter !== drawn[i - 1]), drawn)
  await pickMode(host, "last")
  now = await see(guest)
  check("a new mode clears the letter", now.round.mode === "last" && !now.round.letter, now.round)
}

async function writing() {
  const teams = await game(3, 3, 0)
  const [host, guest, third] = teams as [Team, Team, Team]
  await act(host, "startGame")
  const { round, good, all } = await begin(host)
  const seconds = (Date.parse(round.ends_at) - Date.parse(round.starts_at)) / 1000
  check("the time limit is the host's", seconds === 300, round)

  await save(guest, round.id, { شهر: "نیمه", غذا: good, "دسته‌ی ساختگی": "x" })
  await save(guest, round.id, { شهر: `  ${good}  ` })
  const mine = (await see(guest)).round.answers
  check("answers are saved, only in real categories",
    mine.length === 2 && mine.every((answer: any) => answer.text === good), mine)
  check("other teams' answers are hidden", (await see(host)).round.answers.length === 0)
  let reply = await send(`{ answers(where: { text: { _like: "%" } }) { text } }`, {}, host.token)
  check("also when asked for directly", reply.data?.answers.length === 0, reply)

  reply = await finish(guest, round.id, {})
  check("can't finish with a blank", refused(reply, "incomplete"), reply)
  const wrong = (LETTERS.first.find((letter) => letter !== round.letter) ?? "") + "ست"
  reply = await finish(guest, round.id, { ...all, شهر: wrong })
  check("nor with a word that breaks the rule", refused(reply, "incomplete"), { reply, wrong, fault: faultIn(wrong, "first", round.letter) })
  check("the round goes on", (await see(host)).state === "writing")

  const race = await Promise.all(teams.map((team) => finish(team, round.id, all)))
  const winners = race.filter((item) => item.data)
  const ended = await see(third)
  check("without a buffer, only the first team finishes, even when all try at once",
    winners.length === 1 && ended.round.finished_team_id === teams[race.indexOf(winners[0])]!.id, race)
  check("everyone sees the answers afterwards", ended.state === "scoring" && ended.round.answers.length >= 3, ended)

  reply = await save(third, round.id, { شهر: "لحظه‌ی آخر" })
  check("text typed in the last moment still counts", reply.data, reply)
  await wait(2300)
  reply = await save(third, round.id, { شهر: "خیلی دیر" })
  check("after that, answers are locked", refused(reply, "round-over"), reply)

  // The next round
  reply = await next(guest, round.id)
  check("only the host moves on", refused(reply, "host-only"), reply)
  reply = await next(host, round.id)
  check("no next round before the scoring is done", refused(reply, "moved-on"), reply)
  await skipScoring(host, round.id)
  await Promise.all([next(host, round.id), next(host, round.id)])
  check("a double tap doesn't skip a round", (await see(host)).round.number === 2)
  const second = await begin(host)
  check("a letter isn't used twice in a game", second.round.letter !== round.letter)
  reply = await save(guest, round.id, { شهر: "دور قبل" })
  check("answers for an old round don't land in the new one", refused(reply, "round-over"), reply)
}

async function stopping() {
  const [host, guest, third] = (await game(3, 1)) as [Team, Team, Team]
  await act(host, "startGame")
  const { round } = await begin(host, "last")
  await vote(guest, round.id)
  await vote(host, round.id)
  await vote(guest, round.id, false)
  await vote(third, round.id)
  let now = await see(host)
  check("a withdrawn vote doesn't count", now.state === "writing" && now.round.stop_votes.length === 2, now)
  await vote(guest, round.id)
  now = await see(host)
  check("the round stops when every team agrees", now.state === "scoring" && now.round.ended_by === "agreed", now)
  await skipScoring(host, round.id)
  await next(host, round.id)
  check("after the last round the game ends", (await see(guest)).state === "ended")
}

async function buffer() {
  const [host, guest, third] = (await game(3, 3, 10)) as [Team, Team, Team]
  await act(host, "startGame")
  const { round, good, all } = await begin(host)
  await finish(guest, round.id, all)
  let now = await see(third)
  const left = (Date.parse(now.round.ends_at) - Date.now()) / 1000
  check("the first finish leaves the others the buffer",
    now.state === "writing" && now.round.finished_team_id === guest.id && left > 8 && left <= 10.5, { left, now })
  let reply = await save(guest, round.id, { شهر: "تغییر" })
  check("a finished team can't change its answers", refused(reply, "round-over"), reply)
  reply = await save(third, round.id, { شهر: good })
  check("the others can go on writing", reply.data, reply)
  const before = now.round.ends_at
  await finish(host, round.id, all)
  now = await see(third)
  check("a second finish doesn't restart the buffer",
    now.round.ends_at === before && now.round.finished_team_id === guest.id && now.state === "writing", now)
  await vote(third, round.id)
  now = await see(third)
  check("nobody waits once all have finished or given up", now.state === "scoring" && now.round.ended_by === "finished", now)

  const late = (await game(2, 1, 120)) as [Team, Team]
  await act(late[0], "startGame")
  const second = await begin(late[0])
  sql(`UPDATE rounds SET ends_at = now() + interval '3 seconds' WHERE id = '${second.round.id}'`)
  await finish(late[0], second.round.id, second.all)
  await wait(4500)
  now = await see(late[1])
  check("the buffer can't outlast the time limit", now.state === "scoring" && now.round.ended_by === "finished", now)
}

async function timeUp() {
  const [host, guest] = (await game(2)) as [Team, Team]
  await act(host, "startGame")
  const { round, good } = await begin(host, "second")
  await save(guest, round.id, { شهر: good })
  // Runs out while the server is down
  sql(`UPDATE rounds SET ends_at = now() + interval '1 second' WHERE id = '${round.id}'`)
  execFileSync("docker", ["compose", "restart", "-t", "1", "server"], { cwd: new URL("..", import.meta.url), stdio: "ignore" })
  await wait(3500)
  const now = await see(host)
  check("time runs out even if the server was restarted", now.state === "scoring" && now.round.ended_by === "time", now)
  check("and what was written is kept", now.round.answers.some((answer: any) => answer.text === good), now)
}

try {
  await Promise.all([drawing(), writing(), stopping(), buffer()])
  await timeUp() // on its own, because it restarts the server
} finally {
  cleanUp()
}
report()
