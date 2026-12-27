import { createClient, type Client } from "graphql-ws"
import { useCallback, useEffect, useState } from "react"
import {
  GAME_SUBSCRIPTION,
  getToken,
  openGame,
  setToken,
  toGame,
  WS_URL,
  type Entry,
  type Game,
  type GameRow,
} from "./api"
import { mySecret } from "./identity"

export type View =
  | { status: "loading" }
  | { status: "open"; removed: boolean }
  | { status: "missing" | "started" | "full" }
  | { status: "member"; game: Game; teamId: string }

/** Keeps this phone's view of the game live, and reconnects by itself. */
export function useGame(code: string) {
  const [view, setView] = useState<View>({ status: "loading" })
  const [online, setOnline] = useState(true)
  const [round, setRound] = useState(0)
  const reload = useCallback(() => setRound((value) => value + 1), [])

  useEffect(() => {
    let stopped = false
    let wasMember = false
    let client: Client | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    let hiddenAt = 0

    function restart(delay: number) {
      if (stopped) return
      void client?.dispose()
      client = undefined
      clearTimeout(retry)
      retry = setTimeout(open, delay)
    }

    async function open() {
      let entry: Entry
      try {
        entry = await openGame(code, mySecret())
      } catch {
        if (!stopped) setOnline(false)
        return restart(2000)
      }
      if (stopped) return
      setOnline(true)
      setToken(entry.token)
      if (entry.status === "member") return watch(entry.teamId!)
      setView(
        entry.status === "open"
          ? { status: "open", removed: wasMember }
          : { status: entry.status }
      )
    }

    function watch(teamId: string) {
      let pongTimer: ReturnType<typeof setTimeout> | undefined
      const current = createClient({
        url: WS_URL,
        keepAlive: 8000,
        retryAttempts: Infinity,
        shouldRetry: () => true,
        retryWait: (tries) =>
          new Promise((done) => setTimeout(done, Math.min(300 * 2 ** tries, 4000))),
        connectionParams: () => ({
          headers: { Authorization: `Bearer ${getToken()}` },
        }),
        on: {
          connected: () => !stopped && setOnline(true),
          closed: () => {
            clearTimeout(pongTimer)
            if (!stopped && client === current) setOnline(false)
          },
          // Notices a connection that died silently, such as on a locked phone
          ping: (received) => {
            if (!received) {
              pongTimer = setTimeout(() => current.terminate(), 4000)
            }
          },
          pong: (received) => {
            if (received) clearTimeout(pongTimer)
          },
        },
      })
      client = current
      current.subscribe<{ games: GameRow[] }>(
        { query: GAME_SUBSCRIPTION },
        {
          next: ({ data, errors }) => {
            if (stopped || client !== current) return
            const row = data?.games[0]
            if (errors) return restart(2000)
            // The team was removed, or the game is gone
            if (!row) return restart(0)
            wasMember = true
            setView({ status: "member", game: toGame(row), teamId })
          },
          // For example an expired token: log in again from the start
          error: () => client === current && restart(2000),
          complete: () => {},
        }
      )
    }

    // A phone that was locked for a while can't trust its old connection.
    function onVisibility() {
      if (document.hidden) hiddenAt = Date.now()
      else if (Date.now() - hiddenAt > 5000) client?.terminate()
    }
    document.addEventListener("visibilitychange", onVisibility)

    void open()
    return () => {
      stopped = true
      clearTimeout(retry)
      document.removeEventListener("visibilitychange", onVisibility)
      void client?.dispose()
    }
  }, [code, round])

  return { view, online, reload }
}
