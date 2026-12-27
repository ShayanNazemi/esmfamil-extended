import { useEffect, useState } from "react"
import { bestWords, type BestWord, type Game } from "./api"
import { goHome } from "./identity"
import { ranked, ScoreList } from "./Standings"
import { LitWord } from "./ui"

const WORDS_PER_TEAM = 3

/** The last page: who won, and the words nobody else came up with. */
export function Ending({ game, teamId }: { game: Game; teamId: string }) {
  const winners = ranked(game).filter((team) => team.place === 1)
  const [words, setWords] = useState<BestWord[]>([])
  useEffect(() => {
    // The page is complete without them, so a failure isn't worth a message.
    bestWords().then(setWords, () => {})
  }, [])

  const best = ranked(game)
    .map((team) => ({
      team,
      words: words
        .filter((word) => word.teamId === team.id)
        .slice(0, WORDS_PER_TEAM),
    }))
    .filter((item) => item.words.length)

  return (
    <main className="lobby ending">
      <header className="winner">
        <p>{winners.length > 1 ? "برنده‌ها" : "برنده"}</p>
        <h1>{winners.map((team) => team.name).join(" و ")}</h1>
        <div className="winner-floor" aria-hidden />
        <strong>{winners[0]?.score} امتیاز</strong>
      </header>
      <ScoreList game={game} teamId={teamId} />
      {best.length > 0 && (
        <section>
          <div className="section-title">
            <h2>کلمه‌های ۲۰ امتیازی</h2>
          </div>
          <div className="glass best">
            {best.map(({ team, words }) => (
              <div key={team.id}>
                <span>{team.name}</span>
                <p>
                  {words.map((word, index) => (
                    <LitWord key={index} word={word.text} mode={word.mode} />
                  ))}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
      <button className="secondary" onClick={goHome}>
        برگشت به صفحه‌ی اول
      </button>
    </main>
  )
}
