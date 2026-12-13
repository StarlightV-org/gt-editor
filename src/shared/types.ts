export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
export type Catalog = Record<string, Json>

export interface Location {
  file: string
  component: string
  line?: number
  before?: string
  target?: string
  after?: string
}

export interface Entry {
  hash: string
  source: Json
  format: "ICU" | "JSX" | "STRING"
  locations: Location[]
}

export interface ProjectSnapshot {
  name: string
  root: string
  defaultLocale: string
  locales: string[]
  output: string
  entries: Entry[]
  warnings: string[]
  extractorVersion: string
  git?: GitSnapshot
}

export interface GitFileStatus {
  kind: "new" | "changed"
  code: string
  staged: string
  worktree: string
  description: string
}

export interface GitSnapshot {
  available: boolean
  files: Record<string, GitFileStatus>
}

export interface LocaleSnapshot {
  locale: string
  catalog: Catalog
  revision: string
  reviewed: string[]
}

export interface SaveRequest {
  locale: string
  hash: string
  value: Json
  revision: string
  reviewed: boolean
}

export function isObject(value: unknown): value is Record<string, Json> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

export function plainText(value: Json): string {
  if (typeof value === "string") return value
  if (Array.isArray(value)) return value.map(plainText).join("")
  if (isObject(value)) {
    if ("k" in value) return `{${value.k}}`
    if ("c" in value) return plainText(value.c)
    if (isObject(value.d) && isObject(value.d.b)) {
      return Object.entries(value.d.b)
        .map(([key, child]) => `${key}: ${plainText(child)}`)
        .join(" | ")
    }
    return `<${value.t ?? "element"} />`
  }
  return ""
}

export function equal(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}
