// The rules that the server and the app both need. Each has a copy of this
// file, and `npm test` in server/ checks that the two are the same. What the
// server decides counts; the app only uses them to show things sooner.

export type Mode = "first" | "second" | "last"

/**
 * Letters that can be drawn. Left out are the ones that hardly any everyday
 * word has in that place.
 */
export const LETTERS: Record<Mode, string[]> = {
  first: [..."ابپتجچحخدرزسشعفقکگلمنوهی"],
  second: [..."ابتدرزسشفکلمنوهی"],
  last: [..."ابتدرزسشکگلمنوهی"],
}

export const MAX_ANSWER_LENGTH = 40

/**
 * Key for comparing words, so that the same word typed on different keyboards
 * matches. «آ» and «ا» count as the same letter. Spaces, half-spaces,
 * punctuation and diacritics are ignored. Every other letter counts as itself.
 */
export function compareKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/آ/g, "ا")
    .replace(/ـ|[^\p{L}\p{N}]/gu, "")
}

/** Text as players typed it, without stray spaces or invisible characters. */
export function tidy(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

const placeOf = (mode: Mode, count: number) =>
  mode === "first" ? 0 : mode === "second" ? 1 : count - 1

export type Fault = "empty" | "short" | "letter"

/** What's wrong with an answer, or null. Whether it's a real word is up to people. */
export function faultIn(text: string, mode: Mode, letter: string): Fault | null {
  const letters = compareKey(text).match(/\p{L}/gu) ?? []
  if (!letters.length) return "empty"
  const found = letters[placeOf(mode, letters.length)]
  const canTell = letters.length > 1 || mode === "first"
  if (canTell && found !== compareKey(letter)) return "letter"
  return letters.length > 1 ? null : "short"
}

/** Where the letter that matters is in the text, with its diacritics. */
export function placeInText(text: string, mode: Mode): [number, number] | null {
  const letters = [...text.matchAll(/(?!ـ)\p{L}\p{M}*/gu)]
  const match = letters[placeOf(mode, letters.length)]
  return match ? [match.index, match.index + match[0].length] : null
}

/** Answers with the same key are the same answer. */
export const answerKey = (text: string, matchKey: string | null) =>
  matchKey ?? compareKey(text)

/**
 * Who votes on an objection: every team that didn't give the answer. If that
 * is only one team, everyone votes, or the objection would always win.
 */
export function votersOn(allTeams: string[], answering: string[]): string[] {
  const others = allTeams.filter((id) => !answering.includes(id))
  return others.length > 1 ? others : allTeams
}
