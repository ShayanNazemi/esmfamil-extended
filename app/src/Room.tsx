import { useEffect } from "react"
import { hostIsHere, joinGame, takeOver, type Game } from "./api"
import { Ending } from "./Ending"
import { goHome, mySecret } from "./identity"
import { Lobby } from "./Lobby"
import { Picking } from "./Picking"
import { Scoring } from "./Scoring"
import { Standings } from "./Standings"
import { TeamNameForm } from "./TeamNameForm"
import { useRequest } from "./ui"
import { useGame } from "./useGame"
import { Welcome } from "./Welcome"
import { Writing } from "./Writing"

const CLOSED = {
  missing: "بازی‌ای با این کد پیدا نشد. کد را دوباره نگاه کنید.",
  started: "این بازی شروع شده و تیم تازه نمی‌پذیرد.",
  full: "این بازی پر است. حداکثر ۱۰ تیم جا می‌شوند.",
}

/** Everything that happens at the address of one game. */
export function Room({ code }: { code: string }) {
  const { view, online, reload } = useGame(code)

  return (
    <>
      {!online && (
        <p className="offline" role="status">
          ارتباط قطع شد. داریم دوباره وصل می‌شویم…
        </p>
      )}
      {view.status === "member" ? (
        <>
          <HostWatch game={view.game} teamId={view.teamId} />
          <Stage game={view.game} teamId={view.teamId} />
        </>
      ) : (
        <Welcome>
          {view.status === "loading" ? (
            <p className="lead">در حال باز کردن بازی…</p>
          ) : view.status === "open" ? (
            <>
              <p className="lead">
                {view.removed
                  ? "تیم شما از بازی بیرون آمد. اگر اشتباه شده، دوباره وارد شوید."
                  : `به بازی ${code} دعوت شده‌اید.`}
              </p>
              <TeamNameForm
                action="ورود به بازی"
                onBack={goHome}
                onSubmit={async (name) => {
                  await joinGame(code, name, mySecret())
                  reload()
                }}
              />
            </>
          ) : (
            <>
              <p className="lead">{CLOSED[view.status]}</p>
              <button className="primary" onClick={goHome}>
                برگشت به صفحه‌ی اول
              </button>
            </>
          )}
        </Welcome>
      )}
    </>
  )
}

/**
 * The host's phone reports that it's there. If it goes silent, the other teams
 * can take over. While writing nobody needs the host, so they aren't disturbed.
 */
function HostWatch({ game, teamId }: { game: Game; teamId: string }) {
  const isHost = game.hostId === teamId
  const { busy, run } = useRequest()
  useEffect(() => {
    if (!isHost) return
    const report = () => {
      if (!document.hidden) hostIsHere().catch(() => {})
    }
    report()
    const timer = setInterval(report, 8000)
    document.addEventListener("visibilitychange", report)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", report)
    }
  }, [isHost])

  if (isHost || !game.hostAway) return null
  if (game.state === "writing" || game.state === "ended") return null
  return (
    <div className="host-away" role="status">
      <p>گوشی میزبان جواب نمی‌دهد.</p>
      <button className="secondary" disabled={busy} onClick={() => run(takeOver)}>
        ما میزبان شویم
      </button>
    </div>
  )
}

function Stage({ game, teamId }: { game: Game; teamId: string }) {
  const { state, round } = game
  if (state === "ended") return <Ending game={game} teamId={teamId} />
  if (state === "lobby" || !round) return <Lobby game={game} teamId={teamId} />
  // The keys give every round a fresh start.
  const props = { game, round, teamId }
  if (state === "picking") return <Picking key={round.id} {...props} />
  if (state === "writing") return <Writing key={round.id} {...props} />
  const category = game.settings.categories[round.scoringIndex]
  if (category === undefined) return <Standings key={round.id} {...props} />
  return <Scoring key={round.id + category} {...props} category={category} />
}
