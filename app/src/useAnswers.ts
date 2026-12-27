import { useEffect, useRef, useState } from "react"
import { finishRound, Problem, saveAnswers, type Answer } from "./api"

const SAVE_AFTER = 500

/**
 * What this team has written. Every change shows at once and is saved in the
 * background, one request at a time, and again after a lost connection.
 */
export function useAnswers(roundId: string, saved: Answer[], teamId: string) {
  const [typed, setTyped] = useState<Record<string, string>>({})
  const unsaved = useRef(new Map<string, string>())
  const saving = useRef<Promise<void> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const textOf = (category: string) =>
    typed[category] ??
    saved.find((item) => item.teamId === teamId && item.category === category)
      ?.text ??
    ""

  /** Takes what isn't saved yet. If sending fails, it's put back. */
  async function sendWith(send: typeof saveAnswers) {
    const batch = [...unsaved.current]
    unsaved.current.clear()
    try {
      await send(
        roundId,
        batch.map(([category, text]) => ({ category, text }))
      )
    } catch (error) {
      for (const [category, text] of batch) {
        // Unless something newer was typed meanwhile
        if (!unsaved.current.has(category)) unsaved.current.set(category, text)
      }
      throw error
    }
  }

  function save() {
    clearTimeout(timer.current)
    if (saving.current || !unsaved.current.size) return
    saving.current = sendWith(saveAnswers)
      .then(
        () => 0,
        (error) =>
          (error as Problem).code === "round-over" ? null : 2000
      )
      .then((again) => {
        saving.current = null
        if (again === null) unsaved.current.clear()
        else if (unsaved.current.size) timer.current = setTimeout(save, again)
      })
  }
  const latestSave = useRef(save)
  latestSave.current = save

  // When the round stops, the last letters are sent right away. The server
  // still accepts them for a moment.
  useEffect(() => () => latestSave.current(), [])

  // The same when the page is refreshed, closed or put in the background.
  useEffect(() => {
    const onLeave = () => latestSave.current()
    const onVisibility = () => document.hidden && onLeave()
    window.addEventListener("pagehide", onLeave)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.removeEventListener("pagehide", onLeave)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])

  return {
    textOf,
    write(category: string, text: string) {
      setTyped((before) => ({ ...before, [category]: text }))
      unsaved.current.set(category, text)
      clearTimeout(timer.current)
      timer.current = setTimeout(save, SAVE_AFTER)
    },
    save,
    async finish() {
      clearTimeout(timer.current)
      // An older save must not arrive after this one.
      await saving.current
      clearTimeout(timer.current)
      try {
        await sendWith(finishRound)
      } catch (error) {
        save()
        throw error
      }
    },
  }
}
