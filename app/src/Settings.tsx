import { useEffect, useRef, useState, type ReactNode } from "react"
import { updateSettings, type Settings } from "./api"
import { CategoryCard, CategoryPanel } from "./Categories"
import { Icon, useNotice } from "./ui"

/**
 * Shows the host's changes at once and saves them in the background, one
 * request at a time, so quick taps can't arrive in the wrong order.
 */
function useDraft(saved: Settings) {
  const notice = useNotice()
  const [draft, setDraft] = useState<Settings | null>(null)
  const latest = useRef<Settings | null>(null)
  const saving = useRef(false)

  // Once the server shows the same settings, the draft has done its job.
  useEffect(() => {
    if (!saving.current && JSON.stringify(saved) === JSON.stringify(draft)) {
      setDraft(null)
    }
  }, [saved, draft])

  async function change(part: Partial<Settings>) {
    const next = { ...(latest.current ?? draft ?? saved), ...part }
    latest.current = next
    setDraft(next)
    if (saving.current) return
    saving.current = true
    try {
      while (latest.current) {
        const sending: Settings = latest.current
        await updateSettings(sending)
        if (latest.current === sending) latest.current = null
      }
    } catch (error) {
      latest.current = null
      setDraft(null)
      notice((error as Error).message)
    } finally {
      saving.current = false
    }
  }

  return { settings: draft ?? saved, change }
}

export function HostSettings({ saved }: { saved: Settings }) {
  const { settings, change } = useDraft(saved)
  const { categories, rounds, timeLimitMinutes, bufferSeconds } = settings
  const [isChoosing, setChoosing] = useState(false)

  return (
    <>
      <Section title="دسته‌ها" note={`${categories.length} دسته`}>
        <CategoryCard categories={categories} onOpen={() => setChoosing(true)} />
      </Section>
      {isChoosing && (
        <CategoryPanel
          categories={categories}
          onChange={(next) => void change({ categories: next })}
          onClose={() => setChoosing(false)}
        />
      )}

      <Section title="اندازه‌ی بازی">
        <div className="glass steppers">
          <Stepper
            label="تعداد دورها"
            unit="دور"
            value={rounds}
            min={1}
            max={20}
            onChange={(value) => change({ rounds: value })}
          />
          <Stepper
            label="حداکثر زمان هر دور"
            unit="دقیقه"
            value={timeLimitMinutes}
            min={5}
            max={60}
            step={5}
            onChange={(value) => change({ timeLimitMinutes: value })}
          />
          <Stepper
            label="فرصت بقیه"
            note="بعد از پایان یک تیم"
            unit="ثانیه"
            value={bufferSeconds}
            min={0}
            max={120}
            step={10}
            onChange={(value) => change({ bufferSeconds: value })}
          />
        </div>
      </Section>
    </>
  )
}

/** What the other teams see: the same settings, without the controls. */
export function SettingsSummary({ settings }: { settings: Settings }) {
  return (
    <>
      <Section title="دسته‌ها" note={`${settings.categories.length} دسته`}>
        <CategoryCard categories={settings.categories} />
      </Section>
      <Section title="اندازه‌ی بازی">
        <dl className="glass steppers">
          <div className="stepper">
            <dt>تعداد دورها</dt>
            <dd>{settings.rounds} دور</dd>
          </div>
          <div className="stepper">
            <dt>حداکثر زمان هر دور</dt>
            <dd>{settings.timeLimitMinutes} دقیقه</dd>
          </div>
          <div className="stepper">
            <dt>
              فرصت بقیه <small>بعد از پایان یک تیم</small>
            </dt>
            <dd>{settings.bufferSeconds} ثانیه</dd>
          </div>
        </dl>
      </Section>
    </>
  )
}

function Section(props: { title: string; note?: string; children: ReactNode }) {
  return (
    <section>
      <div className="section-title">
        <h2>{props.title}</h2>
        {props.note && <span>{props.note}</span>}
      </div>
      {props.children}
    </section>
  )
}

function Stepper(props: {
  label: string
  note?: string
  unit: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
}) {
  const { label, note, unit, value, min, max, step = 1, onChange } = props
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span>
        {label} {note && <small>{note}</small>}
      </span>
      <div className="stepper-controls">
        <button
          className="round"
          aria-label="بیشتر"
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + step))}
        >
          <Icon name="plus" />
        </button>
        <output>
          {value} <small>{unit}</small>
        </output>
        <button
          className="round"
          aria-label="کمتر"
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - step))}
        >
          <Icon name="minus" />
        </button>
      </div>
    </div>
  )
}
