import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { placeInText, type Mode } from "./rules"

// ---------- Icons

const PATHS = {
  forward: "M19 12H5m6-6-6 6 6 6", // to the left, which is onwards in Persian
  back: "M5 12h14m-6-6 6 6-6 6",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  share: "M12 15V3m-4 4 4-4 4 4M5 12v8h14v-8",
  check: "m5 12.5 4.5 4.5L19 7.5",
  close: "M6 6l12 12M18 6 6 18",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  pencil: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  crown: "M4 18h16l1.5-10-5 3.5L12 5l-4.5 6.5L2.5 8z",
  dice: "M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5",
  alert: "M12 8v5m0 3.5v.01M12 3 2.5 20h19z",
  link: "M9 15l6-6M10.5 6.5l1.5-1.5a4.2 4.2 0 0 1 6 6l-1.5 1.5M13.5 17.5 12 19a4.2 4.2 0 0 1-6-6l1.5-1.5",
  flag: "M6 21V4h12l-2.5 4.5L18 13H6",
  more: "M12 5.5v.01M12 12v.01M12 18.5v.01",
}

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  )
}

// ---------- A word with one glowing letter

const JOINER = "\u200d"
const connects = (left: string | undefined, right: string | undefined) =>
  /[\p{L}\p{M}]$/u.test(left ?? "") &&
  !/[اآأإٱدذرزژوؤةء]\p{M}*$/u.test(left ?? "") &&
  /^\p{L}/u.test(right ?? "")

/** Lights up the letter the rule is about, or marks it as the wrong one. */
export function LitWord(props: { word: string; mode: Mode; wrong?: boolean }) {
  const { mode, wrong } = props
  const word = props.word.normalize("NFC")
  const place = placeInText(word, mode)
  if (!place) return <span className="lit-word">{word}</span>
  const before = word.slice(0, place[0])
  const letter = word.slice(...place)
  const after = word.slice(place[1])
  // Some browsers cut the joined letters where the colour changes. The
  // invisible joiners keep each part in its connected shape.
  const joinBefore = connects(before, letter) ? JOINER : ""
  const joinAfter = connects(letter, after) ? JOINER : ""
  return (
    <span className="lit-word" role="img" aria-label={word}>
      <span aria-hidden>
        {before + joinBefore}
        <b className={wrong ? "wrong" : ""}>{joinBefore + letter + joinAfter}</b>
        {joinAfter + after}
      </span>
    </span>
  )
}

// ---------- Dialog

export function Dialog(props: {
  title: string
  onClose: () => void
  children: ReactNode
  className?: string
  /** A button next to the title */
  action?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const hasAction = Boolean(props.action)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    // Otherwise the button next to the title would start out focused.
    if (hasAction) title.current!.focus()
    return () => dialog.close()
  }, [hasAction])
  return (
    <dialog
      ref={ref}
      className={`glass dialog ${props.className ?? ""}`}
      aria-label={props.title}
      onCancel={(event) => {
        event.preventDefault()
        props.onClose()
      }}
      onClick={(event) => event.target === ref.current && props.onClose()}
    >
      <div className="dialog-body">
        <div className="dialog-title">
          <h2 ref={title} tabIndex={-1}>
            {props.title}
          </h2>
          {props.action}
        </div>
        {props.children}
      </div>
    </dialog>
  )
}

// ---------- Short messages at the top of the screen

const NoticeContext = createContext<(text: string | null) => void>(() => {})
export const useNotice = () => useContext(NoticeContext)

export function Notices({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ text: string; id: number } | null>(
    null
  )
  const show = useCallback(
    (text: string | null) => setNotice(text ? { text, id: Date.now() } : null),
    []
  )
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!notice) return
    // Shown as a popover, or an open dialog would cover it.
    box.current?.showPopover?.()
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => {
      clearTimeout(timer)
      box.current?.hidePopover?.()
    }
  }, [notice])
  return (
    <NoticeContext value={show}>
      {children}
      <div ref={box} popover="manual" className="notices" role="status">
        {notice && (
          <p key={notice.id} className="notice">
            {notice.text}
          </p>
        )}
      </div>
    </NoticeContext>
  )
}

/** Runs a request once at a time, and shows the player what went wrong. */
export function useRequest() {
  const notice = useNotice()
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  async function run(work: () => Promise<unknown>) {
    if (running.current) return
    running.current = true
    setBusy(true)
    notice(null) // the last problem no longer matters
    try {
      await work()
    } catch (error) {
      notice((error as Error).message)
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return { busy, run }
}
