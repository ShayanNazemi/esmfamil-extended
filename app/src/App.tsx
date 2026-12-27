import { useEffect, useState } from "react"
import { Home } from "./Home"
import { readCode } from "./identity"
import { Room } from "./Room"
import { Notices } from "./ui"

export function App() {
  const [code, setCode] = useState(readCode)
  useEffect(() => {
    const update = () => setCode(readCode())
    window.addEventListener("hashchange", update)
    return () => window.removeEventListener("hashchange", update)
  }, [])

  return (
    <Notices>{code ? <Room key={code} code={code} /> : <Home />}</Notices>
  )
}
