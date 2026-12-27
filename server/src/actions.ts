import { transaction } from "./db.ts"
import { Refusal, type Action, type Input } from "./game.ts"
import { lobbyActions } from "./lobby.ts"
import { roundActions } from "./rounds.ts"
import { scoringActions } from "./scoring.ts"

const actions: Record<string, Action> = {
  ...lobbyActions,
  ...roundActions,
  ...scoringActions,
}

/** Runs one request from a phone. All of it happens, or none of it. */
export async function runAction(name: string, input: Input, teamId?: string) {
  if (!Object.hasOwn(actions, name)) throw new Refusal("bad-request")
  return transaction((db) => actions[name]!(db, input, teamId))
}
