import type { LocaleSnapshot, ProjectSnapshot, SaveRequest } from "../shared/types"

const fragment = new URLSearchParams(window.location.hash.slice(1))
const incomingToken = fragment.get("token")
if (incomingToken) {
  sessionStorage.setItem("gt-editor-token", incomingToken)
  history.replaceState(null, "", window.location.pathname + window.location.search)
}
const token = incomingToken ?? sessionStorage.getItem("gt-editor-token")

async function request<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  if (!token) throw new Error("Open the full URL printed by gt-editor in your terminal. It contains your local session token.")
  const response = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(data !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? `Request failed (${response.status}).`)
  return result
}

export const api = {
  project: () => request<ProjectSnapshot>("/api/project"),
  rescan: () => request<ProjectSnapshot>("/api/rescan", "POST"),
  locale: (locale: string) => request<LocaleSnapshot>(`/api/locale?locale=${encodeURIComponent(locale)}`),
  save: (data: SaveRequest) => request<LocaleSnapshot>("/api/save", "POST", data),
}
