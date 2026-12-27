#!/usr/bin/env node
// Makes a ready-made game and prints a link for each team. The links work side
// by side in one browser, each in its own tab.
//
//   node scripts/test-game.ts         4 teams
//   node scripts/test-game.ts 10      any number, up to 10
//   node scripts/test-game.ts 4 end   already played, on the last page
import { APP, create, join, newSecret, send } from "./client.ts"

const NAMES = ["نخودی‌ها", "قلم‌طلا", "تیم آبی", "بی‌سوادها", "فرهنگستان", "گربه‌ها", "صدآفرین", "مدادرنگی", "عمو حسن", "ته‌جدولی‌ها"]
const count = Math.min(Math.max(Number(process.argv[2] ?? 4) || 4, 1), NAMES.length)

const secrets = NAMES.slice(0, count).map(newSecret)
const host = (await create(NAMES[0]!, secrets[0])).data.createGame
const { code } = host
const tokens: string[] = [host.token]
for (let i = 1; i < count; i++) {
  tokens.push((await join(code, NAMES[i]!, secrets[i])).data.joinGame.token)
}
if (process.argv[3] === "end") await playToTheEnd()

/** Plays two short rounds the way phones would, with words that fit. */
async function playToTheEnd() {
  const CATEGORIES = ["شهر", "غذا", "حیوان", "شغل"]
  const ROUNDS = [
    {
      mode: "first",
      letter: "ب",
      words: [
        ["بوشهر", "باقلاپلو", "ببر", "بنا"],
        ["بوشهر", "بریانی", "بز", ""],
        ["بابل", "باقلاپلو", "", ""],
        ["بندرعباس", "", "ببر", ""],
      ],
    },
    {
      mode: "last",
      letter: "ن",
      words: [
        ["همدان", "", "", ""],
        ["زنجان", "", "کرگدن", ""],
        ["تهران", "فسنجان", "", ""],
        ["تهران", "", "", "باغبان"],
      ],
    },
  ]
  const run = async (token: string, action: string, variables = {}) => {
    const reply = await send(action, variables, token)
    if (reply.errors) throw new Error(JSON.stringify(reply.errors))
    return reply.data
  }
  const lead = (action: string, variables = {}) => run(host.token, action, variables)

  await lead(
    `mutation($c: [String!]!) { updateSettings(categories: $c, rounds: 2, timeLimitMinutes: 20, bufferSeconds: 30) { ok } }`,
    { c: CATEGORIES }
  )
  await lead("mutation { startGame { ok } }")
  for (const { mode, letter, words } of ROUNDS) {
    await lead("mutation($m: String!) { pickMode(mode: $m) { ok } }", { m: mode })
    let round = { id: "", letter: "" }
    while (round.letter !== letter) {
      await lead("mutation { drawLetter { ok } }")
      const { rounds } = await lead(
        "{ rounds(order_by: { number: desc }, limit: 1) { id letter } }"
      )
      round = rounds[0]
    }
    await lead("mutation { startRound { ok } }")
    for (const [i, token] of tokens.entries()) {
      const answers = CATEGORIES.map((category, at) => ({
        category,
        text: words[i]?.[at] ?? "",
      }))
      await run(
        token,
        "mutation($r: String!, $a: [AnswerInput!]!) { saveAnswers(roundId: $r, answers: $a) { ok } }",
        { r: round.id, a: answers }
      )
    }
    for (const token of tokens) {
      await run(token, "mutation($r: String!) { voteToStop(roundId: $r, agree: true) { ok } }", { r: round.id })
    }
    for (const category of CATEGORIES) {
      await lead(
        "mutation($r: String!, $c: String!) { nextCategory(roundId: $r, category: $c) { ok } }",
        { r: round.id, c: category }
      )
    }
    await lead("mutation($r: String!) { nextRound(roundId: $r) { ok } }", { r: round.id })
  }
}

console.log(`Game ${code}\n`)
secrets.forEach((secret, i) =>
  console.log(`${i ? `Team ${i + 1}` : "Host  "}  ${APP}/#${code}/${secret}`)
)
