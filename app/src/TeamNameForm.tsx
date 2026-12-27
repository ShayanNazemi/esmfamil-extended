import { useState } from "react"
import { useRequest } from "./ui"

export function TeamNameForm(props: {
  action: string
  name?: string
  onBack: () => void
  onSubmit: (name: string) => Promise<unknown>
}) {
  const [name, setName] = useState(props.name ?? "")
  const { busy, run } = useRequest()
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void run(() => props.onSubmit(name))
      }}
    >
      <label htmlFor="team-name">اسم تیم شما</label>
      <input
        id="team-name"
        maxLength={20}
        autoComplete="off"
        autoFocus
        placeholder="مثلاً نخودی‌ها"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="actions">
        <button type="button" className="secondary" onClick={props.onBack}>
          برگشت
        </button>
        <button className="primary" disabled={busy || !name.trim()}>
          {props.action}
        </button>
      </div>
    </form>
  )
}
