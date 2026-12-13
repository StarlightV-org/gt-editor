import { readFile, realpath, stat } from "node:fs/promises"
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path"

export interface EditorConfig {
  root: string
  name: string
  defaultLocale: string
  locales: string[]
  src?: string[]
  output: string
  dictionary?: string
  parsingFlags: Record<string, unknown>
}

export function inside(root: string, path: string): boolean {
  const rel = relative(root, path)
  return rel === "" || (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`))
}

// Realpath existing ancestors as well, so symlinks cannot escape the project.
export async function confinedPath(root: string, path: string): Promise<string> {
  const resolved = resolve(root, path)
  if (!inside(root, resolved)) throw new Error("Paths must stay inside the project directory.")
  let ancestor = resolved
  while (true) {
    try {
      const actual = await realpath(ancestor)
      if (!inside(root, actual)) throw new Error("A symlink points outside the project directory.")
      break
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
      const parent = dirname(ancestor)
      if (parent === ancestor) throw error
      ancestor = parent
    }
  }
  return resolved
}

export async function loadConfig(project: string, configFile = "gt.config.json"): Promise<EditorConfig> {
  const root = await realpath(resolve(project))
  const file = await confinedPath(root, configFile)
  const raw = JSON.parse(await readFile(file, "utf8"))
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("The GT config must be a JSON object.")
  const output = raw.files?.gt?.output
  if (typeof output !== "string" || !output.includes("[locale]")) {
    throw new Error("Set files.gt.output to a local path containing [locale] in your GT config.")
  }
  const defaultLocale = raw.defaultLocale ?? "en"
  if (
    typeof defaultLocale !== "string" ||
    !Array.isArray(raw.locales) ||
    raw.locales.some((locale: unknown) => typeof locale !== "string")
  ) {
    throw new Error("defaultLocale must be a string and locales must be an array of locale codes.")
  }
  if (raw.src !== undefined && (!Array.isArray(raw.src) || raw.src.some((pattern: unknown) => typeof pattern !== "string")))
    throw new Error("src must be an array of glob patterns.")
  const locales = [
    ...new Set<string>((raw.locales ?? []).filter((locale: unknown) => typeof locale === "string" && locale !== defaultLocale)),
  ]
  if (!locales.length) throw new Error("Add at least one target locale to your GT config.")
  for (const locale of [defaultLocale, ...locales]) {
    if (!/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/.test(locale)) throw new Error(`Invalid locale: ${locale}`)
    const catalogPath = await confinedPath(root, output.replaceAll("[locale]", locale))
    if (inside(resolve(root, ".gt-editor"), catalogPath))
      throw new Error(".gt-editor is reserved for editor metadata and backups.")
  }
  if (raw.dictionary && typeof raw.dictionary !== "string") throw new Error("dictionary must be a file path.")
  let dictionary = raw.dictionary ? await confinedPath(root, raw.dictionary) : undefined
  if (!dictionary) {
    for (const candidate of ["dictionary.json", "src/dictionary.json"]) {
      try {
        const path = await confinedPath(root, candidate)
        if ((await stat(path)).isFile()) {
          dictionary = path
          break
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
      }
    }
  }
  let name = basename(root)
  try {
    name = JSON.parse(await readFile(resolve(root, "package.json"), "utf8")).name ?? name
  } catch {
    /* Optional metadata. */
  }
  if (!(await stat(root)).isDirectory()) throw new Error("Project path is not a directory.")
  return { root, name, defaultLocale, locales, src: raw.src, output, dictionary, parsingFlags: raw.files?.gt?.parsingFlags ?? {} }
}
