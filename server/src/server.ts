import express from "express"
import { runAction } from "./actions.ts"
import { watchTheClock } from "./clock.ts"
import { Refusal } from "./game.ts"

if (!process.env.DATABASE_URL || !process.env.JWT_KEY) {
  throw new Error("DATABASE_URL and JWT_KEY must be set")
}

const app = express()
app.use(express.json())

// Only Hasura calls this, so the team ID in session_variables can be trusted.
// Never make this port public.
app.post("/actions", async (req, res) => {
  const { action, input, session_variables: session } = req.body
  try {
    res.json(
      await runAction(action.name, input ?? {}, session?.["x-hasura-user-id"])
    )
  } catch (error) {
    const code = error instanceof Refusal ? error.message : "unexpected"
    if (code === "unexpected") console.error(error)
    res.status(400).json({ message: code, extensions: { code } })
  }
})

const PORT = Number(process.env.PORT ?? 3001)
app.listen(PORT, () => console.log(`The referee is listening on ${PORT}`))
void watchTheClock()
