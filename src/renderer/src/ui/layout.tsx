import { useRef } from 'react'

// Panel sizes live in CSS variables on <html> so dragging a splitter never re-renders React.
// They persist per PC in localStorage.

type Pane = 'left' | 'right' | 'dock'
const KEY = 'archeon.layout.v1'
const DEFAULTS: Record<Pane, number> = { left: 270, right: 310, dock: 260 }
const LIMITS: Record<Pane, [number, number]> = { left: [180, 560], right: [240, 600], dock: [140, 900] }
const VAR: Record<Pane, string> = { left: '--left-w', right: '--right-w', dock: '--dock-h' }

let sizes: Record<Pane, number> = { ...DEFAULTS }

function clamp(p: Pane, v: number) {
  const [lo, hi] = LIMITS[p]
  const max = p === 'dock' ? Math.min(hi, Math.round(window.innerHeight * 0.7)) : hi
  return Math.max(lo, Math.min(max, Math.round(v)))
}

function apply() {
  const root = document.documentElement.style
  for (const p of Object.keys(VAR) as Pane[]) root.setProperty(VAR[p], `${sizes[p]}px`)
}

export function loadLayout() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<Pane, number>>
    for (const p of Object.keys(DEFAULTS) as Pane[]) if (typeof saved[p] === 'number') sizes[p] = clamp(p, saved[p]!)
  } catch {
    sizes = { ...DEFAULTS }
  }
  apply()
}

export function resetLayout() {
  sizes = { ...DEFAULTS }
  localStorage.removeItem(KEY)
  apply()
}

function save() {
  localStorage.setItem(KEY, JSON.stringify(sizes))
}

/** A drag handle that resizes one panel. Double-click restores that panel's default size. */
export function Splitter({ pane }: { pane: Pane }) {
  const drag = useRef<{ x: number; y: number; start: number; rtl: boolean } | null>(null)
  const vertical = pane === 'dock'

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, start: sizes[pane], rtl: document.documentElement.dir === 'rtl' }
    document.body.classList.add(vertical ? 'resizing-row' : 'resizing-col')
  }
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const dx = (e.clientX - d.x) * (d.rtl ? -1 : 1)
    const delta = pane === 'left' ? dx : pane === 'right' ? -dx : -(e.clientY - d.y)
    sizes[pane] = clamp(pane, d.start + delta)
    apply()
  }
  const onUp = () => {
    if (!drag.current) return
    drag.current = null
    document.body.classList.remove('resizing-row', 'resizing-col')
    save()
  }
  const onDouble = () => {
    sizes[pane] = DEFAULTS[pane]
    apply()
    save()
  }
  return (
    <div
      className={`splitter ${pane}`}
      role="separator"
      aria-orientation={vertical ? 'horizontal' : 'vertical'}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onDoubleClick={onDouble}
    />
  )
}
