import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import {
  compareKey,
  faultIn,
  LETTERS,
  placeInText,
  tidy,
  type Mode,
} from "../src/rules.ts"

test("آ and ا are the same letter", () => {
  assert.equal(compareKey("آبادان"), compareKey("ابادان"))
  // «آ» typed as two characters: alef, then a combining madda
  assert.equal(compareKey("\u0627\u0653ب"), compareKey("اب"))
})

test("Arabic and Persian keyboards match", () => {
  assert.equal(compareKey("كيك"), compareKey("کیک"))
})

test("spaces, half-spaces, punctuation and diacritics are ignored", () => {
  assert.equal(compareKey("می‌ خواهـم!"), compareKey("میخواهم"))
  assert.equal(compareKey("گُل"), compareKey("گل"))
})

test("other letters stay different", () => {
  assert.notEqual(compareKey("رؤیا"), compareKey("رویا"))
  assert.notEqual(compareKey("سیب"), compareKey("سیر"))
})

test("tidy cleans spacing but keeps half-spaces", () => {
  assert.equal(tidy("  تیم \n  ما "), "تیم ما")
  assert.equal(tidy("نیم‌فاصله"), "نیم‌فاصله")
})

test("the letter is checked in each place", () => {
  assert.equal(faultIn("باران", "first", "ب"), null)
  assert.equal(faultIn("ابر", "second", "ب"), null)
  assert.equal(faultIn("کتاب", "last", "ب"), null)
  assert.equal(faultIn("کتاب", "first", "ب"), "letter")
  assert.equal(faultIn("کتاب", "second", "ب"), "letter")
  assert.equal(faultIn("باران", "last", "ب"), "letter")
})

test("آ and ا are both fine, whichever was drawn", () => {
  for (const word of ["آبادان", "ابادان"]) {
    assert.equal(faultIn(word, "first", "ا"), null)
  }
  assert.equal(faultIn("قرآن", "second", "ر"), null)
  assert.equal(faultIn("مآب", "second", "ا"), null)
})

test("spaces, half-spaces, diacritics and digits don't count as letters", () => {
  assert.equal(faultIn("پژو ۲۰۶", "last", "و"), null)
  assert.equal(faultIn("  گُل مریم ", "second", "ل"), null)
  assert.equal(faultIn("نیم‌فاصله!", "last", "ه"), null)
  assert.equal(faultIn("ك\u064Eباب", "first", "ک"), null)
})

test("unfinished answers", () => {
  assert.equal(faultIn("", "first", "ب"), "empty")
  assert.equal(faultIn(" ۱۲ ", "first", "ب"), "empty")
  assert.equal(faultIn("ب", "first", "ب"), "short")
  assert.equal(faultIn("ک", "first", "ب"), "letter")
  assert.equal(faultIn("ک", "second", "ب"), "short")
  assert.equal(faultIn("ب", "last", "ب"), "short")
})

test("the letter that matters is found in the text as typed", () => {
  const find = (text: string, mode: Mode) => {
    const place = placeInText(text, mode)
    return place && text.slice(...place)
  }
  assert.equal(find("«کتاب»", "first"), "ک")
  assert.equal(find("گُل", "first"), "گُ")
  assert.equal(find("ا ب", "second"), "ب")
  assert.equal(find("پژو ۲۰۶", "last"), "و")
  assert.equal(find("ب", "second"), null)
})

test("every letter that can be drawn passes its own check", () => {
  for (const mode of ["first", "second", "last"] as const) {
    assert.equal(new Set(LETTERS[mode]).size, LETTERS[mode].length)
    for (const letter of LETTERS[mode]) {
      assert.equal(faultIn(letter + letter, mode, letter), null)
    }
  }
})

test("the app has the same rules", () => {
  const read = (path: string) =>
    readFileSync(new URL(path, import.meta.url), "utf8")
  assert.equal(read("../../app/src/rules.ts"), read("../src/rules.ts"))
})
