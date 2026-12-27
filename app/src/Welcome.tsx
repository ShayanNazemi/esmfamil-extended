import { useEffect, useState, type ReactNode } from "react"
import { MODES } from "./modes"
import { LitWord } from "./ui"

/** The tall glass frame that every screen before the lobby sits in. */
export function Welcome({ children }: { children: ReactNode }) {
  return (
    <main className="welcome glass">
      <h1 className="wordmark">
        اسم <span>فامیل</span>
      </h1>
      <Stage />
      <div className="welcome-panel">{children}</div>
    </main>
  )
}

/** Shows the idea of the game: one letter, in three possible places. */
function Stage() {
  const [index, setIndex] = useState(0)
  useEffect(() => {
    const timer = setInterval(
      () => setIndex((value) => (value + 1) % MODES.length),
      2800
    )
    return () => clearInterval(timer)
  }, [])
  const { word, mode } = MODES[index]!
  return (
    <div className="stage">
      <div className="stage-scene">
        <div className="stage-floor" aria-hidden />
        <div className="stage-word" key={word}>
          <LitWord word={word} mode={mode} />
        </div>
      </div>
      <ol className="stage-modes" aria-label="«ب» می‌تواند این‌جاها باشد">
        {MODES.map(({ mode: item, label }, position) => (
          <li key={item} className={position === index ? "on" : ""}>
            {label}
          </li>
        ))}
      </ol>
    </div>
  )
}
