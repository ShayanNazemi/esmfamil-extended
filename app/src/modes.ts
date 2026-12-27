import type { Mode } from "./rules"

// The same letter, «ب», in each position.
export const MODES: { mode: Mode; label: string; word: string }[] = [
  { mode: "first", label: "حرف اول", word: "باران" },
  { mode: "second", label: "حرف دوم", word: "ابر" },
  { mode: "last", label: "حرف آخر", word: "کتاب" },
]

export const labelOf = (mode: Mode) =>
  MODES.find((item) => item.mode === mode)!.label
