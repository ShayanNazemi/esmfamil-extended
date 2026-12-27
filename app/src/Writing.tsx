import { useEffect, useRef, useState } from "react"
import { voteToStop, type Game, type Round } from "./api"
import { serverNow, useSecondsUntil } from "./clock"
import { labelOf } from "./modes"
import { faultIn, MAX_ANSWER_LENGTH, type Mode } from "./rules"
import { Icon, LitWord, useRequest } from "./ui"
import { useAnswers } from "./useAnswers"

export function Writing(props: { game: Game; round: Round; teamId: string }) {
  const { game, round, teamId } = props
  const { categories } = game.settings
  const mode = round.mode!
  const letter = round.letter!

  const answers = useAnswers(round.id, round.answers, teamId)
  const { busy, run } = useRequest()
  const [focused, setFocused] = useState<string | null>(null)
  // Categories the team has been to, so an untouched one isn't a problem yet
  const [visited, setVisited] = useState<ReadonlySet<string>>(new Set())
  const fields = useRef(new Map<string, HTMLInputElement>())

  const items = categories.map((category) => {
    const text = answers.textOf(category)
    return { category, text, fault: faultIn(text, mode, letter) }
  })
  const left = items.filter((item) => item.fault)
  const isDone = round.finishes.includes(teamId)

  function goTo(category: string | undefined) {
    const field = category && fields.current.get(category)
    if (!field) return (document.activeElement as HTMLElement | null)?.blur()
    field.focus({ preventScroll: true })
    field
      .closest("li")!
      .scrollIntoView({ block: "center", behavior: "smooth" })
  }

  /** The next one that needs work, starting over from the top at the end. */
  function goOn(from: string) {
    const start = categories.indexOf(from) + 1
    const order = [...items.slice(start), ...items.slice(0, start)]
    goTo(order.find((item) => item.fault && item.category !== from)?.category)
  }

  function finish() {
    if (!left.length) return void run(answers.finish)
    setVisited(new Set(categories))
    goTo(left[0]!.category)
  }

  return (
    <main className="writing">
      <header className="writing-top">
        <div className="writing-rule">
          <span className="letter-tile glass">{letter}</span>
          <p>
            <strong>{labelOf(mode)}</strong>
            <small>
              دور {round.number} از {game.settings.rounds}
            </small>
          </p>
          {!round.finishedTeamId && (
            <TimeLeft startsAt={round.startsAt!} endsAt={round.endsAt!} />
          )}
        </div>
        {round.finishedTeamId && (
          <LastChance game={game} round={round} isDone={isDone} />
        )}
        <div
          className="progress"
          role="img"
          aria-label={`${items.length - left.length} از ${items.length} دسته کامل است`}
        >
          {items.map(({ category, text, fault }) => (
            <i
              key={category}
              data-tone={toneOf(text, fault, mode, category === focused, visited.has(category))}
            />
          ))}
        </div>
      </header>

      <ul className="fields">
        {items.map(({ category, text, fault }, index) => {
          const isFocused = category === focused
          const tone = toneOf(text, fault, mode, isFocused, visited.has(category))
          return (
            <li key={category} className="field glass" data-tone={tone}>
              <label htmlFor={`answer-${index}`}>{category}</label>
              <span className="field-note" id={`note-${index}`}>
                {tone === "good" && <Icon name="check" />}
                {tone === "bad" && (
                  <>
                    <Icon name="alert" /> {labelOf(mode)} «{letter}» نیست
                  </>
                )}
                {tone === "unfinished" && (
                  <>
                    <Icon name="alert" />{" "}
                    {fault === "short" ? "ناتمام است" : "خالی مانده"}
                  </>
                )}
              </span>
              <div className="field-box">
                <input
                  id={`answer-${index}`}
                  ref={(element) => {
                    if (element) fields.current.set(category, element)
                    else fields.current.delete(category)
                  }}
                  value={text}
                  readOnly={isDone}
                  maxLength={MAX_ANSWER_LENGTH}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint={left.length > (fault ? 1 : 0) ? "next" : "done"}
                  aria-invalid={tone === "bad"}
                  aria-describedby={`note-${index}`}
                  onChange={(event) => answers.write(category, event.target.value)}
                  onFocus={() => setFocused(category)}
                  onBlur={() => {
                    setFocused(null)
                    setVisited((before) => new Set(before).add(category))
                    answers.save()
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing) return
                    event.preventDefault()
                    goOn(category)
                  }}
                />
                {/* Lies over the field and shows which letter is meant */}
                {!isFocused && text && (
                  <span className="field-shown" aria-hidden>
                    <LitWord word={text} mode={mode} wrong={fault === "letter"} />
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <footer className="bottom-bar glass">
        {isDone ? (
          <p className="stop-note">
            {round.finishes.length} تیم از {game.teams.length} تیم تمام کرده‌اند.
            جواب‌های شما ثبت شد.
          </p>
        ) : (
          <>
            <StopVote game={game} round={round} teamId={teamId} />
            <button
              className={left.length ? "secondary" : "primary"}
              disabled={busy}
              onClick={finish}
            >
              {left.length ? (
                `${left.length} دسته مانده`
              ) : (
                <>
                  <Icon name="check" /> تمام!
                </>
              )}
            </button>
          </>
        )}
      </footer>

      <Countdown startsAt={round.startsAt!} letter={letter} mode={mode} />
    </main>
  )
}

type Tone = "new" | "typing" | "good" | "bad" | "unfinished"

/**
 * How a category looks. A field in use is only marked wrong when more typing
 * can't fix it: the last letter, for one, isn't known until the team moves on.
 */
function toneOf(
  text: string,
  fault: ReturnType<typeof faultIn>,
  mode: Mode,
  isFocused: boolean,
  isVisited: boolean
): Tone {
  if (!fault) return "good"
  if (fault === "letter") return isFocused && mode === "last" ? "typing" : "bad"
  if (isFocused) return "typing"
  return text || isVisited ? "unfinished" : "new"
}

function TimeLeft({ startsAt, endsAt }: { startsAt: number; endsAt: number }) {
  // Stands still during the countdown
  const seconds = Math.min(
    useSecondsUntil(endsAt),
    Math.round((endsAt - startsAt) / 1000)
  )
  const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
  return (
    <time className="time-left" dir="ltr" data-short={seconds <= 60}>
      {text}
    </time>
  )
}

/** Once a team has finished, the time the others still have. */
function LastChance(props: { game: Game; round: Round; isDone: boolean }) {
  const { game, round, isDone } = props
  const seconds = useSecondsUntil(round.endsAt!)
  // How much of the bar is left when it appears, also after a refresh
  const [start] = useState(() => {
    const left = Math.max(0, round.endsAt! - serverNow())
    return { left, part: left / (game.settings.bufferSeconds * 1000 || 1) }
  })
  const first = game.teams.find((team) => team.id === round.finishedTeamId)
  useEffect(() => {
    if (!isDone && navigator.userActivation?.hasBeenActive) {
      navigator.vibrate?.([80, 60, 80])
    }
  }, [])

  return (
    <div className="last-chance" data-done={isDone} role="status">
      <p>
        <strong>
          {isDone ? "شما تمام کردید!" : `«${first?.name}» تمام کرد!`}
        </strong>
        <span>
          {isDone ? "بقیه هنوز فرصت دارند." : "تا صفر شدن زمان بنویسید."}
        </span>
      </p>
      <b aria-hidden>{seconds}</b>
      <i
        style={{
          animationDuration: `${start.left}ms`,
          width: `${Math.min(1, start.part) * 100}%`,
        }}
      />
    </div>
  )
}

/** Ending the round with blanks, which needs every team to agree. */
function StopVote(props: { game: Game; round: Round; teamId: string }) {
  const { game, round, teamId } = props
  const { busy, run } = useRequest()
  const agreed = round.stopVotes.includes(teamId)
  const asking = game.teams.filter((team) => round.stopVotes.includes(team.id))
  const waitingFor = game.teams.filter(
    ({ id }) => !round.stopVotes.includes(id) && !round.finishes.includes(id)
  ).length

  return (
    <>
      {asking.length > 0 && (
        <p className="stop-note" role="status">
          {agreed
            ? `منتظر موافقت ${waitingFor} تیم دیگر برای پایان دور`
            : asking.length === 1
              ? `«${asking[0]!.name}» می‌خواهد دور همین‌جا تمام شود.`
              : `${asking.length} تیم می‌خواهند دور همین‌جا تمام شود.`}
        </p>
      )}
      <button
        className="secondary"
        disabled={busy}
        onClick={() => run(() => voteToStop(round.id, !agreed))}
      >
        {agreed ? "ادامه می‌دهیم" : asking.length ? "موافقیم" : "پایان با توافق"}
      </button>
    </>
  )
}

function Countdown(props: { startsAt: number; letter: string; mode: Mode }) {
  const seconds = useSecondsUntil(props.startsAt)
  if (!seconds) return null
  return (
    <div className="countdown" role="status">
      <p>
        {labelOf(props.mode)}: <b>{props.letter}</b>
      </p>
      <strong key={seconds}>{seconds}</strong>
    </div>
  )
}
