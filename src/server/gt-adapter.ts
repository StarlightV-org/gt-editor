import { createInlineUpdates } from "gt/react/parse/createInlineUpdates"
import { createDictionaryUpdates } from "gt/react/parse/createDictionaryUpdates"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { parse } from "@babel/parser"
import { confinedPath, type EditorConfig } from "./config.js"
import type { Entry, Json, Location, ProjectSnapshot } from "../shared/types.js"
import { readGitStatus } from "./git.js"

export const EXTRACTOR_VERSION = "2.29.0"
type Range = { name: string; start: number; end: number }

function functionRanges(code: string): Range[] {
  const ranges: Range[] = []
  const ast = parse(code, { sourceType: "unambiguous", plugins: ["typescript", "jsx"] })
  const visit = (value: unknown) => {
    if (!value || typeof value !== "object") return
    if (Array.isArray(value)) {
      value.forEach(visit)
      return
    }
    const node = value as Record<string, unknown>
    const id = node.id as { name?: string; type?: string } | undefined
    const init = node.init as { type?: string } | undefined
    if (
      id?.name &&
      (node.type === "FunctionDeclaration" ||
        (node.type === "VariableDeclarator" && ["ArrowFunctionExpression", "FunctionExpression"].includes(init?.type ?? ""))) &&
      typeof node.start === "number" &&
      typeof node.end === "number"
    ) {
      ranges.push({ name: id.name, start: node.start, end: node.end })
    }
    for (const [key, child] of Object.entries(node)) {
      if (!["loc", "comments", "tokens", "errors"].includes(key)) visit(child)
    }
  }
  visit(ast)
  return ranges
}

// The only version-sensitive GT imports live in this adapter. No cloud API,
// CLI configuration loader, enqueue workflow, or project code is executed.
export async function extractProject(config: EditorConfig): Promise<ProjectSnapshot> {
  if (resolve(process.cwd()) !== config.root) throw new Error("The extractor must run from the project directory.")
  const options = { conditionNames: ["development", "browser", "module", "import", "require", "default"] }
  type Library = Parameters<typeof createInlineUpdates>[0]
  const results = []
  for (const library of ["gt-react", "gt-node"]) {
    results.push(
      await createInlineUpdates(
        library as Library,
        false,
        config.src,
        {
          autoderive: false,
          enableAutoJsxInjection: false,
          legacyGtReactImportSource: false,
          ...config.parsingFlags,
          includeSourceCodeContext: true,
        },
        options
      )
    )
  }
  const updates = results.flatMap((result) => result.updates)
  const warnings = [...new Set(results.flatMap((result) => result.warnings))]
  const errors = [...new Set(results.flatMap((result) => result.errors))]
  if (errors.length) throw new Error(errors.join("\n\n"))
  if (config.dictionary) {
    if (!config.dictionary.endsWith(".json")) {
      warnings.push("Only JSON dictionaries are extracted. JavaScript and TypeScript dictionaries are not executed.")
    } else {
      const errors: string[] = []
      updates.push(...(await createDictionaryUpdates(config.dictionary, errors, warnings)))
      if (errors.length) throw new Error(errors.join("\n"))
    }
  }
  const sourceFiles = new Map<string, { code: string; ranges: Range[] }>()
  const entries = new Map<string, Entry>()
  for (const update of updates) {
    const hash = update.metadata.hash
    if (!hash) continue
    const metadata = update.metadata as typeof update.metadata & {
      filePaths?: string[]
      sourceCode?: Record<string, { before?: string; target?: string; after?: string }[]>
    }
    const locations: Location[] = []
    for (const file of metadata.filePaths ?? []) {
      let source = sourceFiles.get(file)
      if (!source) {
        try {
          const path = await confinedPath(config.root, file)
          const code = (await readFile(path, "utf8")).replaceAll("\r\n", "\n")
          source = { code, ranges: functionRanges(code) }
          sourceFiles.set(file, source)
        } catch {
          /* Source snippets remain available if a parser cannot identify the component. */
        }
      }
      for (const snippet of metadata.sourceCode?.[file] ?? [{}]) {
        const needle = snippet.target?.replaceAll("\r\n", "\n")
        // Include surrounding lines to disambiguate identical calls in a file.
        const context = [snippet.before, snippet.target, snippet.after].filter(Boolean).join("\n").replaceAll("\r\n", "\n")
        const contextAt = source?.code.indexOf(context) ?? -1
        const offset =
          contextAt >= 0
            ? contextAt + (snippet.before ? snippet.before.replaceAll("\r\n", "\n").length + 1 : 0)
            : needle
              ? (source?.code.indexOf(needle) ?? -1)
              : -1
        const enclosing = source?.ranges
          .filter((range) => range.start <= offset && range.end >= offset)
          .sort((a, b) => a.end - a.start - (b.end - b.start))[0]
        locations.push({
          file: file.replaceAll("\\", "/"),
          component: enclosing?.name ?? "Module",
          line: source && offset >= 0 ? source.code.slice(0, offset).split("\n").length : undefined,
          ...snippet,
        })
      }
    }
    const existing = entries.get(hash)
    if (existing) {
      for (const location of locations) {
        if (!existing.locations.some((item) => item.file === location.file && item.line === location.line))
          existing.locations.push(location)
      }
    } else
      entries.set(hash, {
        hash,
        source: update.source as Json,
        format: update.dataFormat === "ICU" ? "ICU" : update.dataFormat === "JSX" ? "JSX" : "STRING",
        locations,
      })
  }
  return {
    name: config.name,
    root: config.root,
    defaultLocale: config.defaultLocale,
    locales: config.locales,
    output: config.output,
    entries: [...entries.values()],
    warnings,
    extractorVersion: EXTRACTOR_VERSION,
    git: await readGitStatus(config.root),
  }
}
