import { useState } from "react"
import {
  leaveGame,
  makeHost,
  removeTeam,
  renameTeam,
  startGame,
  type Game,
  type Team,
} from "./api"
import { goHome } from "./identity"
import { Invite } from "./Invite"
import { HostSettings, SettingsSummary } from "./Settings"
import { TeamNameForm } from "./TeamNameForm"
import { Dialog, Icon, useRequest } from "./ui"

export function Lobby({ game, teamId }: { game: Game; teamId: string }) {
  const isHost = game.hostId === teamId
  const [open, setOpen] = useState<"leave" | "rename" | Team | null>(null)
  const { busy, run } = useRequest()
  const close = () => setOpen(null)
  const chosen = typeof open === "object" ? open : null

  return (
    <main className="lobby">
      <header className="top-bar">
        <button
          className="round glass"
          aria-label="خروج از بازی"
          onClick={() => setOpen("leave")}
        >
          <Icon name="back" />
        </button>
        <h1>اتاق انتظار</h1>
      </header>

      <Invite code={game.code} />

      <section aria-labelledby="teams-title">
        <div className="section-title">
          <h2 id="teams-title">تیم‌ها</h2>
          <span>{game.teams.length} از 10</span>
        </div>
        <ul className="teams">
          {game.teams.map((team) => (
            <TeamTile
              key={team.id}
              team={team}
              isMine={team.id === teamId}
              isHost={team.id === game.hostId}
              onOpen={
                team.id === teamId
                  ? () => setOpen("rename")
                  : isHost
                    ? () => setOpen(team)
                    : undefined
              }
            />
          ))}
        </ul>
      </section>

      {isHost ? (
        <HostSettings saved={game.settings} />
      ) : (
        <SettingsSummary settings={game.settings} />
      )}

      <footer className="bottom-bar glass">
        {isHost ? (
          <>
            <button
              className="primary"
              disabled={busy || game.teams.length < 2}
              onClick={() => run(startGame)}
            >
              شروع بازی <Icon name="forward" />
            </button>
            {game.teams.length < 2 && (
              <p>برای شروع، دست‌کم دو تیم لازم است.</p>
            )}
          </>
        ) : (
          <p>منتظر میزبان هستیم تا بازی را شروع کند.</p>
        )}
      </footer>

      {open === "rename" && (
        <Dialog title="تغییر اسم تیم" onClose={close}>
          <TeamNameForm
            action="ذخیره"
            name={game.teams.find((team) => team.id === teamId)?.name}
            onBack={close}
            onSubmit={async (name) => {
              await renameTeam(name)
              close()
            }}
          />
        </Dialog>
      )}
      {open === "leave" && (
        <Dialog title="از بازی بیرون می‌روید؟" onClose={close}>
          <p>
            {game.teams.length === 1
              ? "تیم دیگری در بازی نیست، پس بازی پاک می‌شود."
              : isHost
                ? "تیم بعدی میزبان می‌شود."
                : "تا بازی شروع نشده، با همین کد می‌توانید برگردید."}
          </p>
          <div className="actions">
            <button className="secondary" onClick={close}>
              می‌مانم
            </button>
            <button
              className="danger"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await leaveGame()
                  goHome()
                })
              }
            >
              بیرون می‌روم
            </button>
          </div>
        </Dialog>
      )}
      {chosen && (
        <Dialog title={chosen.name} onClose={close}>
          <div className="stack">
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await makeHost(chosen.id)
                  close()
                })
              }
            >
              <Icon name="crown" /> میزبان شود
            </button>
            <button
              className="danger"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await removeTeam(chosen.id)
                  close()
                })
              }
            >
              <Icon name="close" /> حذف از بازی
            </button>
            <button className="quiet" onClick={close}>
              بستن
            </button>
          </div>
        </Dialog>
      )}
    </main>
  )
}

function TeamTile(props: {
  team: Team
  isMine: boolean
  isHost: boolean
  onOpen?: () => void
}) {
  const { team, isMine, isHost, onOpen } = props
  const role = [isMine && "شما", isHost && "میزبان"]
    .filter(Boolean)
    .join("، ")
  const content = (
    <>
      <span className="initial" aria-hidden>
        {[...team.name][0]}
      </span>
      <span className="team-text">
        <strong>{team.name}</strong>
        {role && <small>{role}</small>}
      </span>
      {onOpen && <Icon name={isMine ? "pencil" : "more"} />}
    </>
  )
  return (
    <li className={isMine ? "mine" : ""}>
      {onOpen ? (
        <button className="team glass" onClick={onOpen}>
          {content}
        </button>
      ) : (
        <div className="team glass">{content}</div>
      )}
    </li>
  )
}
