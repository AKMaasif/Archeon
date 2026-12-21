import { useEffect, useState } from 'react'

/**
 * Numeric input that edits a value in display units and commits on Enter or blur.
 * `scale` converts stored metres to display units (1000 for millimetres).
 */
export function Num({ value, onChange, scale = 1, step, min, digits = 3, width }: { value: number; onChange: (v: number) => void; scale?: number; step?: number; min?: number; digits?: number; width?: number }) {
  const fmt = (v: number) => String(Math.round(v * scale * 10 ** digits) / 10 ** digits)
  const [text, setText] = useState(fmt(value))
  useEffect(() => setText(fmt(value)), [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    const n = Number(text.replace(',', '.'))
    if (!Number.isFinite(n) || (min !== undefined && n / scale < min)) {
      setText(fmt(value))
      return
    }
    if (Math.abs(n / scale - value) > 1e-9) onChange(n / scale)
  }
  return (
    <input
      type="number"
      step={step}
      value={text}
      style={width ? { width } : undefined}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') {
          setText(fmt(value))
          ;(e.target as HTMLInputElement).blur()
        }
      }}
    />
  )
}
