import { useEffect, useState } from "react"

let offset = 0

/** Learns how far this phone's clock is from the server's. */
export function setServerTime(serverTime: number, askedAt: number) {
  const now = Date.now()
  offset = serverTime + (now - askedAt) / 2 - now
}

/** The time on the server, so that all phones count down together. */
export const serverNow = () => Date.now() + offset

/** Whole seconds until a moment, updated as they pass. Zero once it's over. */
export function useSecondsUntil(moment: number): number {
  const [, tick] = useState(0)
  const left = Math.max(0, moment - serverNow())
  const seconds = Math.ceil(left / 1000)
  useEffect(() => {
    if (!seconds) return
    // Wakes up just after the number changes
    const wait = (moment - serverNow()) % 1000 || 1000
    const timer = setTimeout(() => tick((value) => value + 1), Math.max(wait, 0) + 15)
    return () => clearTimeout(timer)
  })
  return seconds
}
