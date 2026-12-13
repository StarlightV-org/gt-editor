import { useRef, useState } from "react"

export function PanelResize({
  label,
  value,
  min,
  max,
  onChange,
  onReset,
  className = "",
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  onReset: () => void
  className?: string
}) {
  const origin = useRef<{ pointer: number; x: number; width: number } | undefined>(undefined)
  const [resizing, setResizing] = useState(false)
  return (
    <hr
      className={`panel-resize ${className}`}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value} pixels`}
      tabIndex={0}
      data-resizing={resizing}
      title={`${label}. Drag or use arrow keys. Double-click to reset.`}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.currentTarget.focus()
        origin.current = { pointer: event.pointerId, x: event.clientX, width: value }
        event.currentTarget.setPointerCapture(event.pointerId)
        setResizing(true)
      }}
      onPointerMove={(event) => {
        if (origin.current?.pointer === event.pointerId) onChange(origin.current.width + event.clientX - origin.current.x)
      }}
      onPointerUp={(event) => {
        if (origin.current?.pointer !== event.pointerId) return
        origin.current = undefined
        setResizing(false)
        event.currentTarget.releasePointerCapture(event.pointerId)
      }}
      onLostPointerCapture={() => {
        origin.current = undefined
        setResizing(false)
      }}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 50 : 10
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
          event.preventDefault()
          onChange(event.key === "Home" ? min : event.key === "End" ? max : value + (event.key === "ArrowRight" ? step : -step))
        }
      }}
    />
  )
}
