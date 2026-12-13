export const SOURCE_MIN = 180
export const MESSAGES_MIN = 220
export const DETAIL_MIN = 320
export const HANDLE_WIDTH = 6
export const DEFAULT_WIDTHS = { source: 248, messages: 304 }

export function panelMaximum(
  panel: "source" | "messages",
  width: number,
  widths: typeof DEFAULT_WIDTHS,
  sourceVisible: boolean
): number {
  const other = panel === "source" ? widths.messages : sourceVisible ? widths.source : 0
  const minimum = panel === "source" ? SOURCE_MIN : MESSAGES_MIN
  return Math.max(minimum, width - other - DETAIL_MIN - HANDLE_WIDTH * (sourceVisible ? 2 : 1))
}

export function clampPanel(panel: "source" | "messages", value: number, maximum: number): number {
  const minimum = panel === "source" ? SOURCE_MIN : MESSAGES_MIN
  return Math.round(Math.max(minimum, Math.min(Number.isFinite(value) ? value : DEFAULT_WIDTHS[panel], maximum)))
}
