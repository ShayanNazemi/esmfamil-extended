import { useMemo } from "react"
import { encode } from "uqr"
import { Icon, useNotice } from "./ui"

export function Invite({ code }: { code: string }) {
  const notice = useNotice()
  const link = `${location.origin}${location.pathname}#${code}`

  async function copy() {
    notice(
      (await copyText(link))
        ? "لینک کپی شد."
        : "کپی نشد. کد را برای بقیه بخوانید."
    )
  }

  return (
    <section className="invite glass" aria-label="دعوت از تیم‌ها">
      <div className="invite-text">
        <span>کد بازی</span>
        <strong dir="ltr">{code}</strong>
        <div className="invite-actions">
          <button className="secondary" onClick={copy}>
            <Icon name="copy" /> کپی لینک
          </button>
          {"share" in navigator && (
            <button
              className="secondary icon-only"
              aria-label="فرستادن لینک"
              onClick={() =>
                // Rejects when the player closes the share sheet
                navigator
                  .share({ title: "اسم فامیل", url: link })
                  .catch(() => {})
              }
            >
              <Icon name="share" />
            </button>
          )}
        </div>
      </div>
      <QrCode text={link} />
    </section>
  )
}

function QrCode({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const { data, size } = encode(text, { border: 2 })
    const path = data
      .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")))
      .join("")
    return { size, path }
  }, [text])
  return (
    <svg
      className="qr"
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="کد QR برای ورود به بازی"
      shapeRendering="crispEdges"
    >
      <path d={path} />
    </svg>
  )
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // The modern way needs HTTPS. This one also works over Wi-Fi while testing.
    const field = document.createElement("textarea")
    field.value = text
    field.style.position = "fixed"
    document.body.append(field)
    field.select()
    const copied = document.execCommand("copy")
    field.remove()
    return copied
  }
}
