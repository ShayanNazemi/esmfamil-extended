# اسم فامیل

A Persian, right-to-left party game for phones, based on the classic «اسم فامیل». Teams race to write a word for every category, then judge the answers together. The twist: the letter can be the **first, second or last** one of the word.

| Draw a letter | Write | Vote |
| :---: | :---: | :---: |
| <img src="docs/letter.jpg" width="250" alt="The three mode cards, with the letter ب drawn from a wheel of glass letters"> | <img src="docs/writing.jpg" width="250" alt="The list of categories, with a word that breaks the letter rule marked in red and empty ones in yellow"> | <img src="docs/voting.jpg" width="250" alt="The answers for one category, with this team's own card in turquoise and a vote on another team's answer"> |

A whole game can be played on your own computer and the phones around it. It isn't online yet.

## How to play

Each team shares one phone, with 2 to 10 teams in a game.

1. **Gather.** One team creates the game and becomes the host. The others join with a link, a QR code or a 5-digit code. The host chooses the categories, the number of rounds and the time limits.
2. **Draw.** Before each round, the host picks where the letter goes, and a wheel draws the letter on every phone at once.
3. **Write.** Words that break the letter rule are marked right away. When a team finishes, the others get a last countdown (30 seconds, unless the host changes it). All teams can also agree to stop early.
4. **Judge.** Everyone goes through the answers one category at a time. Any team can object to another team's answer, and the others vote. Half in favour is enough to accept it.

| Answer | Points |
| --- | --- |
| The only accepted one in its category | 20 |
| Different from all the others | 10 |
| The same as another team's | 5 |
| Blank, rejected or against the letter rule | 0 |

«آ» and «ا» count as the same letter. [PLAN.md](PLAN.md) has the full rules and what comes next.

## Run it locally

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
docker compose up -d --build
```

Open <http://localhost:5200>. If that port is taken: `APP_PORT=5300 docker compose up -d`.

To play on phones, open the game through your computer's Wi-Fi address instead of `localhost`, on the same network. Then the link and QR code in the lobby work for them too. On a Mac, `ipconfig getifaddr en0` shows the address.

To start over with an empty database: `docker compose down --volumes`.

## Test it

```bash
node scripts/test-game.ts 4     # a ready-made game, with a link for each team
node scripts/test-game.ts 4 end # the same, already played: opens on the last page
node scripts/test-backend.ts    # the lobby's rules and permissions
node scripts/test-rounds.ts     # a round's rules (restarts the local server once)
node scripts/test-scoring.ts    # points, objections, votes, a missing host
cd server && npm test           # the letter rules
```

The scripts need Node 24 or newer. The links from `test-game.ts` work side by side in one browser, each in its own tab. Each one contains that team's secret, so they are only for testing.

## Where things are

| Path | What it is |
| --- | --- |
| `app/` | The screens (React). Colours are at the top of `app/src/styles.css` |
| `server/src/lobby.ts`, `rounds.ts`, `scoring.ts` | The referee: every change to a game happens here |
| `server/src/clock.ts` | What happens when time runs out |
| `server/src/points.ts` | The points, and when a vote rejects an answer |
| `server/src/rules.ts` | The letter rules, and which letters can be drawn. `app/src/rules.ts` must be an exact copy |
| `hasura/` | Database tables, and who may read what |
| `docs/` | The screenshots above |

After changing something in `hasura/`, run `docker compose restart hasura`. The app and the server update by themselves.
