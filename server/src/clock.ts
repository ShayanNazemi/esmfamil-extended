import { transaction } from "./db.ts"
import { endRound } from "./rounds.ts"

const HOST_AWAY_SECONDS = 25
const CHECK_EVERY_MS = 300

/** Ends the rounds whose time is up. */
async function endLateRounds() {
  await transaction(async (db) => {
    const { rows } = await db.query<{ id: string }>(
      `SELECT games.id FROM games JOIN rounds ON rounds.game_id = games.id
       WHERE games.state = 'writing' AND rounds.ended_at IS NULL
         AND rounds.ends_at <= clock_timestamp()
       FOR UPDATE OF games SKIP LOCKED`
    )
    for (const { id } of rows) await endRound(db, id, "time")
  })
}

async function noticeMissingHosts() {
  await transaction((db) =>
    db.query(
      `UPDATE games SET host_away = true WHERE NOT host_away AND state <> 'ended'
         AND host_seen_at < clock_timestamp() - make_interval(secs => $1)`,
      [HOST_AWAY_SECONDS]
    )
  )
}

/** All deadlines are in the database, so a restart doesn't lose any. */
export async function watchTheClock() {
  for (const check of [endLateRounds, noticeMissingHosts]) {
    try {
      await check()
    } catch (error) {
      // Right after an update, the tables may not have been changed yet.
      const { code } = error as { code?: string }
      if (code !== "42P01" && code !== "42703") console.error(error)
    }
  }
  setTimeout(watchTheClock, CHECK_EVERY_MS)
}
