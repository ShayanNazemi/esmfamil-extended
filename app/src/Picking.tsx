import {
  drawLetter,
  pickMode,
  startRound,
  type Game,
  type Round,
} from "./api"
import { LetterWheel, useSettled } from "./LetterWheel"
import { labelOf, MODES } from "./modes"
import { LETTERS } from "./rules"
import { Icon, LitWord, useRequest } from "./ui"

/** Before each round: the host picks the mode, then a letter is drawn. */
export function Picking(props: { game: Game; round: Round; teamId: string }) {
  const { game, round, teamId } = props
  const isHost = game.hostId === teamId
  const { mode, letter } = round
  const settled = useSettled(round.drawnAt)
  const { busy, run } = useRequest()

  return (
    <main className="picking">
      <header className="round-title">
        <h1>
          دور {round.number} <small>از {game.settings.rounds}</small>
        </h1>
        <p>
          {!mode
            ? isHost
              ? "حرف کجای کلمه باشد؟"
              : "میزبان دارد جای حرف را انتخاب می‌کند."
            : "کلمه‌ها این شکلی‌اند"}
        </p>
      </header>

      <div className="modes" data-chosen={Boolean(mode)}>
        {MODES.map((item) => (
          <button
            key={item.mode}
            className="mode glass"
            aria-pressed={mode === item.mode}
            // Not while the wheel turns, or its result would vanish
            disabled={!isHost || busy || (letter !== null && !settled)}
            onClick={() => run(() => pickMode(item.mode))}
          >
            <LitWord word={item.word} mode={item.mode} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <LetterWheel
        letters={LETTERS[mode ?? "first"]}
        letter={letter}
        drawnAt={round.drawnAt}
      />

      <p className="verdict" role="status">
        {mode && letter && settled && (
          <>
            {labelOf(mode)}: <b>{letter}</b>
          </>
        )}
      </p>

      <footer className="picking-actions">
        {!isHost ? (
          <p>
            {letter && settled
              ? "آماده باشید، میزبان دور را شروع می‌کند."
              : letter
                ? "حرف دارد انتخاب می‌شود…"
                : "منتظر میزبان هستیم."}
          </p>
        ) : letter ? (
          <>
            <button
              className="secondary"
              disabled={busy || !settled}
              onClick={() => run(drawLetter)}
            >
              <Icon name="dice" /> یک حرف دیگر
            </button>
            <button
              className="primary"
              disabled={busy || !settled}
              onClick={() => run(startRound)}
            >
              شروع دور <Icon name="forward" />
            </button>
          </>
        ) : (
          <button
            className="primary"
            disabled={busy || !mode}
            onClick={() => run(drawLetter)}
          >
            <Icon name="dice" /> انتخاب حرف
          </button>
        )}
      </footer>
    </main>
  )
}
