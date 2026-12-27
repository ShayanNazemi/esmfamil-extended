import pg from "pg"

export type Db = pg.PoolClient

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
// An idle connection that drops must not bring the server down.
pool.on("error", (error) => console.error(error))

/** Runs everything or nothing. */
export async function transaction<T>(work: (db: Db) => Promise<T>): Promise<T> {
  const db = await pool.connect()
  try {
    await db.query("BEGIN")
    const result = await work(db)
    await db.query("COMMIT")
    return result
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {})
    throw error
  } finally {
    db.release()
  }
}
