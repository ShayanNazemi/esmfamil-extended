import assert from "node:assert/strict"
import { test } from "node:test"
import { pointsFor, verdict } from "../src/points.ts"
import { votersOn } from "../src/rules.ts"

const points = (...answers: (string | null)[]) =>
  // null is a blank or rejected answer
  pointsFor(answers.map((key) => ({ key: key ?? "x", accepted: key !== null })))

test("20 for the only accepted answer, 10 if unique, 5 if shared", () => {
  assert.deepEqual(points("سیب", null, null), [20, 0, 0])
  assert.deepEqual(points("سیب", "موز", null), [10, 10, 0])
  assert.deepEqual(points("سیب", "سیب", "موز"), [5, 5, 10])
  assert.deepEqual(points("سیب", "سیب"), [5, 5])
  assert.deepEqual(points(null, null), [0, 0])
})

test("a rejected answer no longer counts for the others", () => {
  const key = "سیب"
  const one = { key, accepted: true }
  assert.deepEqual(pointsFor([one, { key, accepted: false }]), [20, 0])
  assert.deepEqual(
    pointsFor([one, { key, accepted: false }, { key: "موز", accepted: true }]),
    [10, 0, 10]
  )
})

const yes = { reject: false }
const no = { reject: true }

test("nothing is decided until everyone has voted", () => {
  assert.equal(verdict(2, [no]), null)
  assert.equal(verdict(5, [no, no, no]), null)
  assert.equal(verdict(4, [no, yes, yes]), null)
})

test("half in favour is enough to accept", () => {
  assert.equal(verdict(2, [no, yes]), false)
  assert.equal(verdict(4, [no, no, yes, yes]), false)
  assert.equal(verdict(2, [no, no]), true)
  assert.equal(verdict(3, [no, no, yes]), true)
  assert.equal(verdict(3, [no, yes, yes]), false)
})

test("when the host closes a vote, missing votes count in favour", () => {
  assert.equal(verdict(3, [no], true), false)
  assert.equal(verdict(4, [no, no], true), false)
  assert.equal(verdict(3, [no, no], true), true)
})

test("the teams that gave the answer don't vote, unless only one is left", () => {
  assert.deepEqual(votersOn(["a", "b", "c"], ["a"]), ["b", "c"])
  assert.deepEqual(votersOn(["a", "b"], ["a"]), ["a", "b"])
  assert.deepEqual(votersOn(["a", "b", "c"], ["a", "b"]), ["a", "b", "c"])
})
