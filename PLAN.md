# Extended esm famil: plan

Status on 2026-12-27: steps 1 to 3 (the lobby, writing and scoring) are built and run on the owner's Mac, so a whole game can be played. Next is step 4: trying it on real phones and polishing.

A Persian, right-to-left party game for phones, based on «اسم فامیل». Teams race to write a word for every category that follows a letter rule, then the group scores the answers together.

What's extended: the letter can be the **first, second or last** letter of the word, and the categories are broader than the classic ones.

## Decided

- One shared phone per team, at most 10 teams. To the app, a team is one phone with a name.
- Points: 20, 10, 5 or 0 (see Scoring).
- When a team fills everything correctly and finishes, the others get a buffer: a countdown at the top of their screens. At zero, scoring starts. All teams can also agree to stop.
- The host sets the buffer in the lobby, from 0 to 120 seconds. It starts at 30.
- A very long time limit, as a safety net for a category nobody can fill.
- The app checks the letter rule. Only people judge whether a word fits its category.
- «آ» and «ا» are the same letter, whichever one a team types. No other special letter rules.
- The look: dark navy, frosted glass, glowing blue (see Look).
- The same kind of stack as `pantomime-extended`, in a separate project with its own database.

## Defaults, unless the owner changes them

These were suggested to the owner, who hasn't explicitly confirmed them.

1. When time runs out, scoring starts by itself, so one lost phone can't block the game.
2. With only two teams, an answer is rejected only if both agree. Otherwise the objecting team would always win. The same goes for more teams if all but one wrote the same word: then everyone votes.
3. If a team can't vote, for example because its phone died, the host can finish the vote without it. Missing votes then count as "accept".
4. If the host's phone is gone, another team can take over as host. Their phones offer it after about 25 seconds of silence, except while writing, when nobody needs the host. The old host comes back as a normal team.
5. Only spelling variants of a word match automatically. The host can mark other answers as the same, such as «سیب» and «سیب قرمز».

## How a game goes

### 1. Lobby

- One phone creates the game and becomes the host. It is also a team.
- Other teams join by link or code and choose a team name.
- The host sets the categories, the number of rounds, the time limit and the buffer.

### 2. Writing

- Before each round, the host picks the mode from three cards. Then the server draws a letter that is fair for that mode, and a wheel of letters stops on it on every phone at the same moment. The host can ask for another letter, as often as they like.
- A 3-second countdown starts all phones together.
- All categories are in one list that scrolls. A word that breaks the rule turns red, with the wrong letter marked. One left empty or unfinished turns yellow. Neither stops a team from going on to other categories.
- Answers save while typing, so a refresh loses almost nothing.
- **Finish:** the server checks that every field is filled and follows the rule, locks that team's answers and starts the buffer for the others. The buffer never outlasts the time limit, and ends early if all the others finish or agree to stop.
- **Agreement:** any team can propose going to scoring with blanks. It happens once every team that hasn't finished agrees.

### 3. Scoring

One category at a time, on all phones together:

1. Everyone sees all the answers.
2. Every answer counts unless a team objects to it.
3. The other teams vote on an objection, with no time limit. It's decided once all of them have voted, and half in favour is enough to accept. Teams that wrote the same word are judged together and can't vote on it. Each answer can be judged once.
4. The host moves on to the next category.

| Result | Points |
| --- | --- |
| The only team with an accepted answer | 20 |
| Unique, but other teams also have accepted answers | 10 |
| Same answer as another team | 5 |
| Blank or rejected | 0 |

Work the points out after the objections and the "same answer" marks are settled. Rejecting one answer can turn another team's 10 into 20, or a 5 into 10.

### 4. End

Totals after each round. After the last one: the winner and each team's best words.

## Rules for the server

The server is the referee. Phones only show things and send requests.

- **First to finish:** decided by one atomic update in the database, so two teams can't both win the race.
- **Hidden answers:** other teams' answers can't be read until scoring starts. Enforce this in the database permissions, not only on the screen.
- **Locked answers:** changes are refused once writing is over. Phones should send unsaved text as soon as the round stops, and the server can allow a second or two for it.
- **Each team has a public ID and a secret.** The ID is used for answers and votes. The secret proves which phone is which team, and must never be readable through the API. Don't copy this part from Pantomime: there, every player can read the others' login IDs.
- **The server ends rounds itself** when time runs out, even if it was restarted in between. Pantomime has nothing like this to reuse.

## Persian letters

- Treat Arabic and Persian forms as the same letter: ي/ی and ك/ک.
- Ignore spaces, half-spaces, punctuation and diacritics when finding the second or last letter.
- «آ» and «ا» are the same letter. Every other letter counts as itself.
- These rules are in `server/src/rules.ts`, with an exact copy in the app. So are the letters that can be drawn.
- Each mode needs its own list of fair letters, because some letters are nearly impossible in some positions.

## Look

Taken from a car app design the owner likes.

- Dark navy background with soft blue lights, panels of frosted glass with thin glowing edges, bright blue main buttons, white text
- The signature is a word with one glowing letter, which is also the rule of the game
- Colours and sizes are at the top of `app/src/styles.css`

## Stack

| Piece | Job |
| --- | --- |
| React and TypeScript, current versions | The screens, hosted on GitHub Pages |
| Hasura | Live updates and permissions |
| PostgreSQL | Games, teams, answers, votes |
| Node and TypeScript server | The referee: finish, agree, object, vote, next |
| Caddy, Docker | HTTPS and running it on the server |

Tables so far: `games` (with its settings and categories), `teams`, `rounds`, `answers`, `finishes`, `stop_votes`, `objections`, `votes`.

The server talks to PostgreSQL directly, because the referee needs transactions. Hasura handles live reading, and passes the phones' requests to the server.

### Worth reusing from `../pantomime-extended`

- `deploy/`: the production setup, setup script, backups and guide
- `.github/workflows/site.yml`: checks and publishing to GitHub Pages
- `scripts/update-allowlist.js`: online, the backend accepts only the game's own queries
- `actions-server/src/handlers/joinGame.ts`: joining without accounts
- `actions-server/src/ai/words.ts`: `wordKey`, for comparing Persian spellings. Not used: it merges more letters than this game should
- `scripts/test-backend.js`: a model for testing who may do what
- `app/src/hooks/useServerTimeOffset.ts`: keeping timers in step across phones
- `scripts/test-game.js`: the idea of creating a ready-made game at any stage for testing

Don't copy its front-end libraries, which date from around 2020, or its habit of running game rules on the phones.

### Sharing the server

Both games could probably run on the same Lightsail server (1 GB of memory; Pantomime's backend used about 255 MB in a test). Only one Caddy can use ports 80 and 443, so it would have to serve both games. Decide this before going online.

## Build order

Each step ends with something the owner can try on their Mac.

1. **Lobby (done):** create, join, team names, settings, reconnecting
2. **Writing (done):** letter and mode, live checks, finish, agreement, time limit. And the buffer after the first finish
3. **Scoring (done):** reveal, objections, votes, same-answer marks, points
4. **Finish:** polish, testing on real phones
5. **Online:** GitHub Pages and the server

Test with several browsers at once from step 1. The cases most likely to break: two teams finishing together, a phone dropping out during a vote, and answers typed in the last second.

## Still to ask the owner

- The starting list of categories. For now there is a placeholder list, and hosts can add their own
- How long the "very long" time limit should be. For now it's 20 minutes, and hosts can pick 5 to 60
- The final name
