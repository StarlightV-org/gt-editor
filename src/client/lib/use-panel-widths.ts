import { useEffect, useRef, useState } from "react"
import { clampPanel, DEFAULT_WIDTHS, panelMaximum } from "../../shared/layout"

export function usePanelWidths(treeOpen: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(window.innerWidth)
  const [viewport, setViewport] = useState(window.innerWidth)
  const [widths, setWidths] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("gt-editor-layout") ?? "null")
      return {
        source: clampPanel("source", saved?.source ?? DEFAULT_WIDTHS.source, 640),
        messages: clampPanel("messages", saved?.messages ?? DEFAULT_WIDTHS.messages, 800),
      }
    } catch {
      return DEFAULT_WIDTHS
    }
  })
  const sourceVisible = treeOpen && viewport > 900
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const update = () => {
      setWidth(root.getBoundingClientRect().width)
      setViewport(window.innerWidth)
    }
    const observer = new ResizeObserver(update)
    observer.observe(root)
    window.addEventListener("resize", update)
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", update)
    }
  }, [])
  useEffect(() => {
    setWidths((previous) => {
      const next = { ...previous }
      next.messages = clampPanel("messages", next.messages, panelMaximum("messages", width, next, sourceVisible))
      if (sourceVisible) next.source = clampPanel("source", next.source, panelMaximum("source", width, next, true))
      return next.source === previous.source && next.messages === previous.messages ? previous : next
    })
  }, [width, sourceVisible])
  useEffect(() => {
    try {
      localStorage.setItem("gt-editor-layout", JSON.stringify(widths))
    } catch {
      /* Storage is optional. */
    }
  }, [widths])
  return {
    ref,
    widths,
    maxSource: panelMaximum("source", width, widths, sourceVisible),
    maxMessages: panelMaximum("messages", width, widths, sourceVisible),
    resize: (panel: "source" | "messages", value: number) =>
      setWidths((previous) => ({
        ...previous,
        [panel]: clampPanel(panel, value, panelMaximum(panel, width, previous, sourceVisible)),
      })),
  }
}
