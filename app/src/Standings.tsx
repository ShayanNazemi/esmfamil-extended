import { nextRound, type Game, type Round } from "./api"
import { Icon, useRequest } from "./ui"

/** The teams by score. Teams with equal scores share a place. */
export function ranked(game: Game) {
  const teams = [...game.teams].sort((a, b) => b.score - a.score)
  return teams.map((team) => ({
    ...team,
    place: teams.findIndex((other) => other.score === team.score) + 1,
  }))
}

export function ScoreList(props: {
  game: Game
  teamId: string
  /** What each team got in this round */
  gained?: (teamId: string) => number
}) {
  const { game, teamId, gained } = props
  const teams = ranked(game)
  const top = Math.max(1, teams[0]?.score ?? 0)
  return (
    <ol className="scores">
      {teams.map((team, index) => (
        <li
          key={team.id}
          className={`glass ${team.id === teamId ? "me" : ""}`}
          style={{ animationDelay: `${index * 70}ms` }}
        >
          <i style={{ width: `${(team.score / top) * 100}%` }} />
          <span className="place">{team.place}</span>
          <strong>{team.name}</strong>
          {gained && <small>{gained(team.id)}+</small>}
          <b>{team.score}</b>
        </li>
      ))}
    </ol>
  )
}

/** Between rounds: the totals so far. */
export function Standings(props: { game: Game; round: Round; teamId: string }) {
  const { game, round, teamId } = props
  const isHost = game.hostId === teamId
  const isLast = round.number >= game.settings.rounds
  const { busy, run } = useRequest()
  const gained = (id: string) =>
    round.answers
      .filter((answer) => answer.teamId === id)
      .reduce((sum, answer) => sum + answer.points, 0)

  return (
    <main className="lobby">
      <header className="round-title">
        <h1>امتیازها</h1>
        <p>
          بعد از دور {round.number} از {game.settings.rounds}
        </p>
      </header>
      <ScoreList game={game} teamId={teamId} gained={gained} />
      <footer className="bottom-bar glass">
        {isHost ? (
          <button
            className="primary"
            disabled={busy}
            onClick={() => run(() => nextRound(round.id))}
          >
            {isLast ? "برنده کیست؟" : "دور بعد"} <Icon name="forward" />
          </button>
        ) : (
          <p>منتظر میزبان هستیم.</p>
        )}
      </footer>
    </main>
  )
}
