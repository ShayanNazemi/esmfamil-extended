/**
 * The points of one category. A rejected answer must not affect the others, so
 * it's left out of the comparison: that can turn a 10 into 20, or a 5 into 10.
 */
export function pointsFor(answers: { key: string; accepted: boolean }[]) {
  const accepted = answers.filter((answer) => answer.accepted)
  return answers.map((answer) => {
    if (!answer.accepted) return 0
    if (accepted.length === 1) return 20
    const same = accepted.filter((other) => other.key === answer.key)
    return same.length > 1 ? 5 : 10
  })
}

/**
 * Whether an answer is rejected, or null until everyone has voted. Half of the
 * voters in favour is enough to accept it. If the host closes the vote early,
 * the missing votes count in favour.
 */
export function verdict(
  voters: number,
  votes: { reject: boolean }[],
  isClosed = false
): boolean | null {
  if (votes.length < voters && !isClosed) return null
  return votes.filter((vote) => vote.reject).length * 2 > voters
}
