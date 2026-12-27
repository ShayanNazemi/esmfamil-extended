// What the scripts share: talking to the running game the way a phone does.
import { randomBytes } from "node:crypto"

export const APP = (process.env.APP_URL ?? "http://localhost:5200").replace(/\/$/, "")
export const newSecret = () => randomBytes(16).toString("hex")

export async function send(query: string, variables = {}, token?: string): Promise<any> {
  const response = await fetch(`${APP}/v1/graphql`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  }).catch(() => {
    console.error("The game isn't running. Start it with: docker compose up -d")
    process.exit(1)
  })
  return response.json()
}

const ENTRY = "status code teamId token"

export const create = (teamName: string, secret = newSecret()) =>
  send(
    `mutation($teamName: String!, $secret: String!) { createGame(teamName: $teamName, secret: $secret) { ${ENTRY} } }`,
    { teamName, secret }
  )
export const join = (code: string, teamName: string, secret = newSecret()) =>
  send(
    `mutation($code: String!, $teamName: String!, $secret: String!) { joinGame(code: $code, teamName: $teamName, secret: $secret) { ${ENTRY} } }`,
    { code, teamName, secret }
  )
export const open = (code: string, secret: string) =>
  send(
    `mutation($code: String!, $secret: String!) { openGame(code: $code, secret: $secret) { ${ENTRY} } }`,
    { code, secret }
  )

let failed = 0
export function check(name: string, passed: unknown, detail?: unknown) {
  console.log(`${passed ? "ok  " : "FAIL"} ${name}`)
  if (passed) return
  failed++
  console.log("     ", JSON.stringify(detail))
}
export const refused = (reply: any, code: string) =>
  reply.errors?.[0]?.extensions?.code === code
export function report() {
  console.log(failed ? `\n${failed} failed` : "\nAll passed")
  process.exitCode = failed ? 1 : 0
}
