import { useState } from "react"
import { createGame } from "./api"
import { mySecret } from "./identity"
import { TeamNameForm } from "./TeamNameForm"
import { Icon } from "./ui"
import { Welcome } from "./Welcome"

export function Home() {
  const [step, setStep] = useState<"start" | "create" | "code">("start")
  const back = () => setStep("start")

  return (
    <Welcome>
      {step === "start" && (
        <>
          <p className="lead">
            یک حرف، چند دسته و تیم‌هایی که مسابقه می‌دهند. هر تیم با یک گوشی
            بازی می‌کند.
          </p>
          <button className="primary" onClick={() => setStep("create")}>
            ساختن بازی <Icon name="forward" />
          </button>
          <button className="secondary" onClick={() => setStep("code")}>
            ورود با کد
          </button>
        </>
      )}
      {step === "create" && (
        <TeamNameForm
          action="ساختن بازی"
          onBack={back}
          onSubmit={async (name) => {
            const { code } = await createGame(name, mySecret())
            location.hash = code
          }}
        />
      )}
      {step === "code" && <CodeForm onBack={back} />}
    </Welcome>
  )
}

function CodeForm({ onBack }: { onBack: () => void }) {
  const [code, setCode] = useState("")
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        location.hash = code
      }}
    >
      <label htmlFor="code">کد بازی</label>
      <input
        id="code"
        className="code-input"
        dir="ltr"
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        placeholder="۱۲۳۴۵"
        value={code}
        onChange={(event) =>
          setCode(
            event.target.value
              .normalize("NFKC")
              // Persian and Arabic digits, as typed on their keyboards
              .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
              .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
              .replace(/\D/g, "")
              .slice(0, 5)
          )
        }
      />
      <div className="actions">
        <button type="button" className="secondary" onClick={onBack}>
          برگشت
        </button>
        <button className="primary" disabled={code.length < 5}>
          ادامه <Icon name="forward" />
        </button>
      </div>
    </form>
  )
}
