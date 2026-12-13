import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import { loadConfig } from "../src/server/config.js"
import type { ProjectSnapshot } from "../src/shared/types.js"

export async function fixture() {
  const base = resolve(tmpdir(), "opencode")
  await mkdir(base, { recursive: true })
  const root = await mkdtemp(resolve(base, "gt-editor-test-"))
  await mkdir(resolve(root, "src"))
  await mkdir(resolve(root, "translations"))
  await writeFile(resolve(root, "package.json"), JSON.stringify({ name: "editor-fixture" }))
  await writeFile(
    resolve(root, "gt.config.json"),
    JSON.stringify({
      defaultLocale: "en",
      locales: ["de", "fr"],
      src: ["src/**/*.{ts,tsx}"],
      files: { gt: { output: "translations/[locale].json" } },
    })
  )
  await writeFile(resolve(root, "translations/de.json"), `${JSON.stringify({ legacy: "Keep this translation" }, null, 2)}\n`)
  const config = await loadConfig(root)
  const snapshot: ProjectSnapshot = {
    name: config.name,
    root,
    defaultLocale: "en",
    locales: config.locales,
    output: config.output,
    entries: [
      { hash: "greeting", source: "Hello, {name}", format: "ICU", locations: [] },
      { hash: "plain", source: "Save", format: "ICU", locations: [] },
      { hash: "jsx", source: ["Hello ", { i: 1, k: "name", v: "v" }, "!"], format: "JSX", locations: [] },
    ],
    warnings: [],
    extractorVersion: "2.29.0",
  }
  return { root, config, snapshot, cleanup: () => rm(root, { recursive: true, force: true }) }
}
