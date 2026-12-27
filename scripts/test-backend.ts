#!/usr/bin/env node
// Checks who may do and read what in the lobby, against the running local game.
// Its games are deleted at the end. Rounds are checked by test-rounds.ts.
import { check, create, join, newSecret, open, refused, report, send } from "./client.ts"

const teamsOf = async (token: string) =>
  (await send("{ games { host_team_id teams(order_by: { created_at: asc }) { id name } } }", {}, token)).data.games[0]
const settings = (token: string, changes = {}) =>
  send(
    `mutation($categories: [String!]!, $rounds: Int!, $time: Int!, $buffer: Int!) {
      updateSettings(categories: $categories, rounds: $rounds, timeLimitMinutes: $time, bufferSeconds: $buffer) { ok }
    }`,
    { categories: ["شهر", "غذا"], rounds: 3, time: 10, buffer: 30, ...changes },
    token
  )
const act = (name: string, teamId: string, token: string) =>
  send(`mutation($teamId: String!) { ${name}(teamId: $teamId) { ok } }`, { teamId }, token)
const rename = (teamName: string, token: string) =>
  send("mutation($teamName: String!) { renameTeam(teamName: $teamName) { ok } }", { teamName }, token)
const leave = (token: string) => send("mutation { leaveGame { ok } }", {}, token)

const hostSecret = newSecret()
const host = (await create("آبی", hostSecret)).data.createGame
const code = host.code
const tokens = [host.token]
let reply: any

// Joining
reply = await join(code, "ابي")
check("the same name in another spelling is refused", refused(reply, "name-taken"), reply)
reply = await join(code, "   ")
check("an empty name is refused", refused(reply, "name-empty"), reply)
reply = await join(code, "ن".repeat(21))
check("a long name is refused", refused(reply, "name-long"), reply)
const guestSecret = newSecret()
const guest = (await join(code, "قرمز", guestSecret)).data.joinGame
tokens.push(guest.token)
check("a team can join", guest.status === "member", guest)
reply = await join(code, "یک اسم دیگر", guestSecret)
check("joining twice from one phone keeps the same team", reply.data?.joinGame.teamId === guest.teamId, reply)
reply = await open(code, guestSecret)
check("a refreshed phone gets its team back", reply.data?.openGame.teamId === guest.teamId, reply)
reply = await open(code, newSecret())
check("an unknown phone gets no token", reply.data?.openGame.status === "open" && !reply.data.openGame.token, reply)
reply = await open("00000", newSecret())
check("a wrong code is reported", reply.data?.openGame.status === "missing", reply)

// Who may read what
reply = await send("{ teams { secret } }", {}, guest.token)
check("no team can read a secret", reply.errors, reply)
reply = await send("{ teams(where: { secret: { _is_null: false } }) { id } }", {}, guest.token)
check("nor search by it", reply.errors, reply)
reply = await send("{ games { id } }")
check("strangers can't read games", reply.errors, reply)
const other = (await create("غریبه")).data.createGame
tokens.push(other.token)
reply = await send("{ games { join_code } teams { name } }", {}, other.token)
check("a team only sees its own game", reply.data?.games.length === 1 && reply.data.teams.length === 1, reply)
reply = await send(`mutation { update_games(where: {}, _set: { state: "ended" }) { affected_rows } }`, {}, host.token)
check("even the host can't write to the database", reply.errors, reply)

// Settings
reply = await settings(guest.token)
check("only the host changes settings", refused(reply, "host-only"), reply)
reply = await settings(host.token, { categories: ["آب", "اب", " شهر "] })
const saved = (await send("{ games { categories rounds } }", {}, guest.token)).data.games[0]
check("settings are saved, without repeats", JSON.stringify(saved) === JSON.stringify({ categories: ["آب", "شهر"], rounds: 3 }), { reply, saved })
for (const [name, bad] of Object.entries({
  "no categories": { categories: [] },
  "too many categories": { categories: Array.from({ length: 21 }, (_, i) => `دسته ${i}`) },
  "0 rounds": { rounds: 0 },
  "a 2-hour round": { time: 120 },
  "a negative buffer": { buffer: -10 },
})) {
  reply = await settings(host.token, bad)
  check(`${name}: refused`, refused(reply, "bad-request"), reply)
}

// Names, host and leaving
reply = await rename("آبی", guest.token)
check("renaming to a taken name is refused", refused(reply, "name-taken"), reply)
reply = await rename("سبز", guest.token)
check("a team can rename itself", (await teamsOf(host.token)).teams[1].name === "سبز", reply)
reply = await act("removeTeam", host.teamId, guest.token)
check("only the host removes teams", refused(reply, "host-only"), reply)
reply = await act("removeTeam", other.teamId, host.token)
check("a team in another game can't be removed", refused(reply, "team-gone"), reply)
reply = await act("makeHost", guest.teamId, host.token)
check("the host can hand over", (await teamsOf(host.token)).host_team_id === guest.teamId, reply)
await leave(guest.token)
check("when the host leaves, the next team takes over", (await teamsOf(host.token)).host_team_id === host.teamId)
reply = await send("{ games { id } }", {}, guest.token)
check("a team that left sees nothing", reply.data?.games.length === 0, reply)
reply = await rename("برگشتم", guest.token)
check("and can't act", refused(reply, "not-in-game"), reply)

// A host that disappears. Phones say they're here every few seconds.
reply = await send("mutation { takeOver { ok } }", {}, tokens[0])
check("no taking over while the host is there", refused(reply, "host-back"), reply)

// Everyone at once: 9 places are left for 15 phones
const rush = (await Promise.all(Array.from({ length: 15 }, (_, i) => join(code, `تیم ${i}`)))).map((item) => item.data?.joinGame)
const joined = rush.filter((entry) => entry?.status === "member")
tokens.push(...joined.map((entry) => entry.token))
check("exactly 10 teams fit, even when all join at once", joined.length === 9 && rush.filter((entry) => entry?.status === "full").length === 6, rush.map((entry) => entry?.status))
const twins = await create("دوقلو").then(async (made) => {
  const twinCode = made.data.createGame.code
  const both = await Promise.all([join(twinCode, "همزاد"), join(twinCode, "همزاد")])
  tokens.push(made.data.createGame.token, ...both.map((item) => item.data?.joinGame?.token).filter(Boolean))
  return both
})
check("two teams can't take one name at the same moment", twins.filter((item) => item.data).length === 1, twins)

// Cleaning up: a game is deleted when its last team leaves
for (const token of tokens) await leave(token)
reply = await open(code, hostSecret)
check("an empty game is deleted", reply.data?.openGame.status === "missing", reply)

report()
