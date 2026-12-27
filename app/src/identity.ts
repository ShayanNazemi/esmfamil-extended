// Which phone is this? A secret made once and kept in the browser. The server
// uses it to recognise the team after a refresh, so it's never shown to others.

const KEY = "esmfamil.secret"
const VALID = /^[0-9a-f]{32}$/

function newSecret(): string {
  // crypto.randomUUID needs HTTPS, which a phone testing over Wi-Fi lacks.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")
}

export function mySecret(): string {
  const saved = sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY)
  if (saved && VALID.test(saved)) return saved
  const secret = newSecret()
  localStorage.setItem(KEY, secret)
  return secret
}

/**
 * Reads the game code from an address like #12345. An address like
 * #12345/secret opens the game as one particular team, in this tab only, so
 * several teams can be tested in one browser. The secret is then hidden.
 */
export function readCode(): string | null {
  const [code = "", secret = ""] = location.hash.slice(1).split("/")
  if (VALID.test(secret)) {
    sessionStorage.setItem(KEY, secret)
    history.replaceState(null, "", `#${code}`)
  }
  return /^\d{5}$/.test(code) ? code : null
}

export const goHome = () => {
  location.hash = ""
}
