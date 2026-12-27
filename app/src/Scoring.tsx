import { useState, type ReactNode } from "react"
import {
  closeVote,
  mergeAnswers,
  nextCategory,
  objectTo,
  splitAnswers,
  voteOn,
  type Answer,
  type Game,
  type Objection,
  type Round,
  type Team,
} from "./api"
import { answerKey, compareKey, faultIn, votersOn } from "./rules"
import { Icon, LitWord, useRequest } from "./ui"

type Props = { game: Game; round: Round; teamId: string; category: string }

/** The same answer, with every team that gave it. */
type Group = {
  key: string
  answers: Answer[]
  teamIds: string[]
  points: number
  objection?: Objection
}

function groupAnswers(round: Round, category: string, teams: Team[]) {
  const groups: Group[] = []
  const failed: { team: Team; text: string }[] = []
  for (const team of teams) {
    const answer = round.answers.find(
      (item) => item.teamId === team.id && item.category === category
    )
    if (!answer || faultIn(answer.text, round.mode!, round.letter!)) {
      failed.push({ team, text: answer?.text ?? "" })
      continue
    }
    const objection = round.objections.find(
      (item) => item.category === category && item.teamIds.includes(team.id)
    )
    // A rejected answer stands on its own, whatever the others wrote.
    const key =
      (objection?.rejected ? "rejected " : "") +
      answerKey(answer.text, answer.matchKey)
    const group = groups.find((item) => item.key === key)
    if (group) {
      group.answers.push(answer)
      group.teamIds.push(team.id)
      group.objection ??= objection
    } else {
      groups.push({
        key,
        answers: [answer],
        teamIds: [team.id],
        points: answer.points,
        objection,
      })
    }
  }
  return { groups, failed }
}

/** One category of a finished round, on all phones together. */
export function Scoring({ game, round, teamId, category }: Props) {
  const isHost = game.hostId === teamId
  const { categories } = game.settings
  const { groups, failed } = groupAnswers(round, category, game.teams)
  const isVoting = groups.some((group) => group.objection?.rejected === null)
  const { busy, run } = useRequest()
  // The card that was tapped, which shows what can be done with it
  const [openKey, setOpen] = useState<string | null>(null)
  // The host is looking for another answer that means the same as this one
  const [matchKey, setMatch] = useState<string | null>(null)
  const matching = isVoting
    ? undefined
    : groups.find((group) => group.key === matchKey)
  const isLast = round.scoringIndex === categories.length - 1
  const counts = (group: Group) => !group.objection?.rejected

  function actionsFor(group: Group): ReactNode[] {
    const actions: ReactNode[] = []
    if (!group.objection && !group.teamIds.includes(teamId)) {
      actions.push(
        <button
          key="object"
          className="object"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await objectTo(round.id, category, group.teamIds[0]!)
              setOpen(null)
            })
          }
        >
          <Icon name="flag" /> اعتراض دارم
        </button>
      )
    }
    if (!isHost || isVoting || !counts(group)) return actions
    if (groups.filter(counts).length > 1) {
      actions.push(
        <button
          key="match"
          className="secondary"
          onClick={() => {
            setMatch(group.key)
            setOpen(null)
          }}
        >
          <Icon name="link" /> یکی است با…
        </button>
      )
    }
    if (isMerged(group)) {
      actions.push(
        <button
          key="split"
          className="secondary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await splitAnswers(round.id, category, group.teamIds[0]!)
              setOpen(null)
            })
          }
        >
          جدا کردن
        </button>
      )
    }
    return actions
  }

  function onTap(group: Group, hasActions: boolean) {
    if (!matching) {
      if (!hasActions) return undefined
      return () => setOpen(openKey === group.key ? null : group.key)
    }
    if (group === matching) return () => setMatch(null)
    if (!counts(group)) return undefined
    return () =>
      void run(async () => {
        const [one, other] = [matching.teamIds[0]!, group.teamIds[0]!]
        await mergeAnswers(round.id, category, one, other)
        setMatch(null)
      })
  }

  return (
    <main className="lobby scoring">
      <header className="scoring-top">
        <span className="letter-tile glass">{round.letter}</span>
        <div>
          <h1>{category}</h1>
          <p>
            دسته‌ی {round.scoringIndex + 1} از {categories.length}
            {round.scoringIndex === 0 && `، ${whyEnded(game, round, teamId)}`}
          </p>
        </div>
      </header>

      {matching && (
        <div className="matching" role="status">
          <p>
            روی جوابی بزنید که با «{matching.answers[0]!.text}» یکی است.
          </p>
          <button className="quiet" onClick={() => setMatch(null)}>
            انصراف
          </button>
        </div>
      )}

      {groups.map((group) => {
        const actions = actionsFor(group)
        return (
          <AnswerCard
            key={group.key}
            {...{ game, round, teamId, group }}
            isOpen={matching ? matching === group : openKey === group.key}
            onTap={onTap(group, actions.length > 0)}
            actions={matching ? [] : actions}
          />
        )
      })}

      {!groups.length && (
        <p className="nobody glass">هیچ تیمی جواب درستی ننوشت.</p>
      )}

      {failed.length > 0 && (
        <section className="failed" aria-label="بدون امتیاز">
          <h2>بدون امتیاز</h2>
          <ul>
            {failed.map(({ team, text }) => (
              <li key={team.id} className={team.id === teamId ? "mine" : ""}>
                <span>{team.id === teamId ? "شما" : team.name}</span>
                {text ? (
                  <LitWord
                    word={text}
                    mode={round.mode!}
                    wrong={faultIn(text, round.mode!, round.letter!) === "letter"}
                  />
                ) : (
                  <span>خالی</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="bottom-bar glass">
        <p>
          {isVoting
            ? "رأی‌گیری در جریان است."
            : "جوابی را قبول ندارید؟ رویش بزنید."}
        </p>
        {isHost && (
          <button
            className="primary"
            disabled={busy || isVoting}
            onClick={() => run(() => nextCategory(round.id, category))}
          >
            {isLast ? "نتیجه‌ی دور" : "دسته‌ی بعد"} <Icon name="forward" />
          </button>
        )}
      </footer>
    </main>
  )
}

function whyEnded(game: Game, round: Round, teamId: string) {
  if (round.endedBy === "time") return "وقت تمام شد"
  if (round.endedBy === "agreed") return "با موافقت همه"
  if (round.finishedTeamId === teamId) return "شما اول تمام کردید"
  const first = game.teams.find((team) => team.id === round.finishedTeamId)
  return `«${first?.name}» اول تمام کرد`
}

/** Whether the host put answers together that are written differently. */
const isMerged = (group: Group) =>
  new Set(group.answers.map((answer) => compareKey(answer.text))).size > 1

function AnswerCard(props: {
  game: Game
  round: Round
  teamId: string
  group: Group
  isOpen: boolean
  /** Missing if there's nothing this team can do with the answer */
  onTap?: () => void
  actions: ReactNode[]
}) {
  const { game, round, teamId, group, isOpen, onTap, actions } = props
  const { objection, points } = group
  const isMine = group.teamIds.includes(teamId)
  const isVoting = objection?.rejected === null
  const others = game.teams
    .filter((team) => group.teamIds.includes(team.id) && team.id !== teamId)
    .map((team) => team.name)
  const words = [
    ...new Map(
      group.answers.map((answer) => [compareKey(answer.text), answer.text])
    ).values(),
  ]

  const content = (
    <>
      <span className="answer-text">
        <span className="answer-by">
          {isMine && <em>شما نوشتید:</em>}
          {others.length > 0 && (
            <span>{(isMine ? "و " : "") + others.join("، ")}</span>
          )}
        </span>
        {words.map((word) => (
          <LitWord key={word} word={word} mode={round.mode!} />
        ))}
        {objection && !isVoting && (
          <span className="ruling">
            {objection.rejected ? "با رأی تیم‌ها رد شد" : "با رأی تیم‌ها قبول شد"}
          </span>
        )}
      </span>
      {/* The key makes the number pop when it changes. */}
      <b
        className="points"
        key={points}
        data-points={points}
        aria-label={`${points} امتیاز`}
      >
        {points}
      </b>
    </>
  )

  return (
    <section
      className="answer glass"
      data-mine={isMine}
      data-open={isOpen || isVoting}
      data-rejected={objection?.rejected === true}
    >
      {onTap && !isVoting ? (
        <button
          className="answer-main"
          aria-expanded={actions.length > 0 ? isOpen : undefined}
          onClick={onTap}
        >
          {content}
        </button>
      ) : (
        <div className="answer-main">{content}</div>
      )}
      {isVoting ? (
        <Vote game={game} objection={objection} teamId={teamId} />
      ) : (
        <div className="answer-drawer" inert={!isOpen}>
          <div>
            <div className="answer-actions">{actions}</div>
          </div>
        </div>
      )}
    </section>
  )
}

function Vote(props: { game: Game; objection: Objection; teamId: string }) {
  const { game, objection, teamId } = props
  const { busy, run } = useRequest()
  const isHost = game.hostId === teamId
  const isMine = objection.teamIds.includes(teamId)
  const voters = votersOn(
    game.teams.map((team) => team.id),
    objection.teamIds
  )
  const mine = objection.votes.find((vote) => vote.teamId === teamId)
  const missing = game.teams.filter(
    ({ id }) =>
      voters.includes(id) && !objection.votes.some((vote) => vote.teamId === id)
  )
  const by = game.teams.find((team) => team.id === objection.byTeamId)

  return (
    <div className="vote">
      <p>
        {by?.id === teamId
          ? "شما اعتراض کردید."
          : `«${by?.name}» به ${isMine ? "جواب شما" : "این جواب"} اعتراض دارد.`}
      </p>
      {voters.includes(teamId) && (
        <div className="vote-buttons">
          <button
            className="secondary"
            aria-pressed={mine?.reject === false}
            disabled={busy}
            onClick={() => run(() => voteOn(objection.id, false))}
          >
            <Icon name="check" /> قبول است
          </button>
          <button
            className="danger"
            aria-pressed={mine?.reject === true}
            disabled={busy}
            onClick={() => run(() => voteOn(objection.id, true))}
          >
            <Icon name="close" /> قبول نیست
          </button>
        </div>
      )}
      <div className="vote-state" role="status">
        <span>
          {voters.includes(teamId) && !mine
            ? "منتظر رأی شما هستیم."
            : `منتظر رأی ${missing.map((team) => team.name).join("، ")}`}
        </span>
        {/* Without this, a team that lost its phone would stop the game. */}
        {isHost && mine && (
          <button
            className="quiet small"
            disabled={busy}
            onClick={() => run(() => closeVote(objection.id))}
          >
            بدون آن‌ها تمام شود
          </button>
        )}
      </div>
    </div>
  )
}
