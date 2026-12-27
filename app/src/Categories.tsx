import {
  BadgeCheck,
  BriefcaseBusiness,
  Building2,
  Car,
  Clapperboard,
  Hand,
  Lamp,
  Palette,
  PawPrint,
  Soup,
  Star,
  User,
  Users,
  type LucideIcon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { compareKey } from "./rules"
import { Dialog, Icon, useNotice } from "./ui"

const MAX_CATEGORIES = 20
const RANDOM_COUNT = 8

/** The ready-made categories. New games start with those in the server's list. */
const GROUPS: { title: string; items: [string, LucideIcon][] }[] = [
  {
    title: "کلاسیک",
    items: [
      ["اسم", User],
      ["فامیل", Users],
      ["شهر/کشور", Building2],
      ["خوراک", Soup],
      ["حیوان", PawPrint],
      ["شغل", BriefcaseBusiness],
      ["اشیا", Lamp],
    ],
  },
  {
    title: "بیشتر",
    items: [
      ["رنگ", Palette],
      ["ماشین", Car],
      ["عضو بدن", Hand],
      ["فیلم و سریال", Clapperboard],
      ["آدم معروف", Star],
      ["برند", BadgeCheck],
    ],
  },
]
const READY_MADE = GROUPS.flatMap((group) => group.items.map(([name]) => name))

/** The chosen categories at a glance. For the host, it opens the panel. */
export function CategoryCard(props: {
  categories: string[]
  onOpen?: () => void
}) {
  const { categories, onOpen } = props
  const names = (
    <span className="category-names">
      {categories.map((name) => (
        <span key={name}>{name}</span>
      ))}
    </span>
  )
  if (!onOpen) return <div className="category-card glass">{names}</div>
  return (
    <button className="category-card glass" onClick={onOpen}>
      {names}
      <span className="category-edit">
        <Icon name="pencil" /> تغییر
      </span>
    </button>
  )
}

export function CategoryPanel(props: {
  categories: string[]
  onChange: (categories: string[]) => void
  onClose: () => void
}) {
  const { categories, onChange, onClose } = props
  const notice = useNotice()
  // The group's own categories. One that's switched off stays here, so it can
  // be switched on again while the panel is open.
  const [own, setOwn] = useState(() =>
    categories.filter((name) => !READY_MADE.includes(name))
  )
  const all = [...READY_MADE, ...own]

  /** Keeps the order of the tiles, whatever the order of the taps. */
  const choose = (names: string[], from = all) =>
    onChange(from.filter((name) => names.includes(name)))

  function toggle(name: string) {
    if (!categories.includes(name)) {
      if (categories.length >= MAX_CATEGORIES) {
        return notice("بیشتر از ۲۰ دسته نمی‌شود.")
      }
      return choose([...categories, name])
    }
    if (categories.length === 1) return notice("دست‌کم یک دسته لازم است.")
    choose(categories.filter((item) => item !== name))
  }

  function pickRandom() {
    const rest = [...all]
    const picked = Array.from(
      { length: Math.min(RANDOM_COUNT, rest.length) },
      () => rest.splice(Math.floor(Math.random() * rest.length), 1)[0]!
    )
    choose(picked)
  }

  /** Whether the name was taken in, so the field can close. */
  function add(name: string): boolean {
    const known = all.find((item) => compareKey(item) === compareKey(name))
    if (known) {
      if (!categories.includes(known)) toggle(known)
      else notice("این دسته از قبل هست.")
      return true
    }
    if (categories.length >= MAX_CATEGORIES) {
      notice("بیشتر از ۲۰ دسته نمی‌شود.")
      return false
    }
    setOwn([...own, name])
    choose([...categories, name], [...all, name])
    return true
  }

  const tile = (name: string, Picture?: LucideIcon) => (
    <button
      key={name}
      className="tile"
      aria-pressed={categories.includes(name)}
      onClick={() => toggle(name)}
    >
      {Picture ? (
        <Picture className="tile-icon" strokeWidth={1.6} aria-hidden />
      ) : (
        <span className="tile-icon tile-letter" aria-hidden>
          {[...name][0]}
        </span>
      )}
      <span className="tile-name">{name}</span>
      <span className="tile-check" aria-hidden>
        <Icon name="check" />
      </span>
    </button>
  )

  return (
    <Dialog
      className="sheet"
      title="دسته‌ها"
      onClose={onClose}
      action={
        <button className="secondary small" onClick={pickRandom}>
          <Icon name="dice" /> شانسی
        </button>
      }
    >
      <div className="sheet-scroll">
        {GROUPS.map(({ title, items }) => (
          <section key={title}>
            <h3>{title}</h3>
            <div className="tiles">
              {items.map(([name, picture]) => tile(name, picture))}
            </div>
          </section>
        ))}
        <section>
          <h3>دسته‌بندی دلخواه</h3>
          <div className="tiles">
            {own.map((name) => tile(name))}
            <NewCategory onAdd={add} />
          </div>
        </section>
      </div>
      <button className="primary" onClick={onClose}>
        تمام، {categories.length} دسته
      </button>
    </Dialog>
  )
}

/** The «+» tile, which turns into a field when tapped. */
function NewCategory({ onAdd }: { onAdd: (name: string) => boolean }) {
  const [name, setName] = useState<string | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const isOpen = name !== null
  useEffect(() => {
    if (isOpen) form.current?.scrollIntoView({ block: "nearest" })
  }, [isOpen])

  if (!isOpen) {
    return (
      <button className="tile tile-new" onClick={() => setName("")}>
        <span className="tile-icon">
          <Icon name="plus" />
        </span>
        <span className="tile-name">دسته‌ی تازه</span>
      </button>
    )
  }
  return (
    <form
      ref={form}
      className="new-category"
      onSubmit={(event) => {
        event.preventDefault()
        const wanted = name.replace(/\s+/g, " ").trim()
        if (compareKey(wanted) && onAdd(wanted)) setName(null)
      }}
    >
      <input
        aria-label="دسته‌ی تازه"
        placeholder="مثلاً خواننده"
        maxLength={25}
        autoComplete="off"
        enterKeyHint="done"
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return
          event.preventDefault() // closes the field, not the whole panel
          setName(null)
        }}
      />
      <button className="secondary" disabled={!compareKey(name)}>
        افزودن
      </button>
    </form>
  )
}
