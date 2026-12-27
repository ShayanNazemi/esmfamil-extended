import { useEffect, useRef, useState } from "react"
import { serverNow } from "./clock"

const SLOTS = 12
const STEP = (2 * Math.PI) / SLOTS
const SPIN_MS = 3600
const RISE_MS = 450

const wrap = (value: number, size: number) => ((value % size) + size) % size
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/** Whether the drawn letter has stopped turning. The same moment on all phones. */
export function useSettled(drawnAt: number | null): boolean {
  const settlesAt = drawnAt === null ? Infinity : drawnAt + SPIN_MS
  const [, refresh] = useState(0)
  useEffect(() => {
    const wait = settlesAt - serverNow()
    if (wait <= 0 || wait === Infinity) return
    const timer = setTimeout(() => refresh((value) => value + 1), wait + 10)
    return () => clearTimeout(timer)
  }, [settlesAt])
  return calm() ? drawnAt !== null : serverNow() >= settlesAt
}

/**
 * Glass letters standing on a turning ring of light. It drifts until a letter
 * is drawn, then spins, slows down and stops with that letter in front.
 *
 * The ring has 12 places but any number of letters: each place takes its next
 * letter while it passes behind, where it can hardly be seen.
 */
export function LetterWheel(props: {
  letters: string[]
  letter: string | null
  drawnAt: number | null
}) {
  const { letters, letter, drawnAt } = props
  const stage = useRef<HTMLDivElement>(null)
  const tiles = useRef<(HTMLSpanElement | null)[]>([])
  const position = useRef(0) // which letter is in front, counting endlessly
  const settled = useSettled(drawnAt)
  const alphabet = letters.join("")

  useEffect(() => {
    const count = alphabet.length
    const from = position.current
    const startedAt = serverNow()
    const settlesAt = (drawnAt ?? 0) + SPIN_MS
    let to = from
    if (letter) {
      // The first place at least three turns ahead that has the drawn letter
      to = Math.ceil(from) + 3 * SLOTS
      to += wrap(alphabet.indexOf(letter) - to, count)
    }
    // A phone that opens the page later shows the letter at once.
    const spin = letter && !calm() ? settlesAt - startedAt : 0
    let last = startedAt
    let frame = 0

    function draw() {
      const now = serverNow()
      const width = stage.current?.clientWidth ?? 0
      let rise = 0 // how far the chosen letter has stepped forward
      if (!letter) {
        if (!calm()) position.current += (now - last) * 0.0006
      } else {
        const part = spin > 0 ? Math.min(1, (now - startedAt) / spin) : 1
        position.current = from + (to - from) * (1 - (1 - part) ** 4)
        if (part === 1) {
          const passed = spin > 0 ? (now - startedAt - spin) / RISE_MS : 1
          rise = 1 - (1 - Math.min(1, passed)) ** 3
        }
      }
      last = now
      const front = position.current

      tiles.current.forEach((tile, slot) => {
        if (!tile) return
        const index = slot + SLOTS * Math.round((front - slot) / SLOTS)
        const angle = (index - front) * STEP
        const depth = (Math.cos(angle) + 1) / 2 // 1 in front, 0 behind
        const chosen = rise > 0 && index === to
        const x = Math.sin(angle) * width * 0.4
        const y = depth * 40 - (chosen ? rise * 46 : 0)
        const scale = 0.45 + depth * 0.55 + (chosen ? rise * 0.95 : 0)
        const text = alphabet[wrap(index, count)]!
        if (tile.textContent !== text) tile.textContent = text
        tile.style.transform = `translate(${x}px, ${y}px) scale(${scale})`
        tile.style.opacity = String(
          (0.08 + 0.92 * depth ** 2) * (chosen ? 1 : 1 - rise * 0.65)
        )
        tile.style.zIndex = String(Math.round(depth * 100) + (chosen ? 100 : 0))
      })
      if (!letter || rise < 1) frame = requestAnimationFrame(draw)
      else if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(40)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [alphabet, letter, drawnAt])

  const status = !letter ? "waiting" : settled ? "settled" : "spinning"
  return (
    <div
      ref={stage}
      className={`wheel ${status}`}
      role="img"
      aria-label={status === "settled" ? `حرف ${letter}` : "چرخ حرف‌ها"}
    >
      <div className="wheel-floor" />
      <div className="wheel-burst" />
      <div className="wheel-tiles" aria-hidden>
        {Array.from({ length: SLOTS }, (_, slot) => (
          <span
            key={slot}
            className="wheel-tile"
            ref={(element) => {
              tiles.current[slot] = element
            }}
          />
        ))}
      </div>
    </div>
  )
}
