import assert from "node:assert/strict"
import { readFile, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { test } from "node:test"
import { extractProject } from "../src/server/gt-adapter.js"
import { ProjectStore } from "../src/server/store.js"
import { fixture } from "./helpers.js"

test("GT extraction is offline and retains native hashes, JSX trees, source locations, and component names", async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  await writeFile(
    resolve(f.root, "src/app.tsx"),
    `
import { T, Var, useGT } from "gt-react"
export function Greeting({ name }: { name: string }) {
  const gt = useGT()
  return <section><T>Hello <strong><Var name="name">{name}</Var></strong>!</T><span>{gt("Welcome, {name}", { name })}</span></section>
}
`
  )
  await writeFile(
    resolve(f.root, "src/background.ts"),
    `
import { msg } from "gt-node"
export const FAILED = msg("Background process failed")
`
  )
  const cwd = process.cwd()
  const originalFetch = globalThis.fetch
  process.chdir(f.root)
  globalThis.fetch = (() => {
    throw new Error("Network access is not allowed during extraction.")
  }) as typeof fetch
  try {
    const snapshot = await extractProject(f.config)
    assert.equal(snapshot.entries.length, 3)
    assert.ok(snapshot.entries.some((entry) => entry.source === "Background process failed"))
    const greeting = snapshot.entries.find((entry) => entry.format === "JSX")
    assert.ok(greeting)
    assert.ok(Array.isArray(greeting.source))
    assert.match(greeting.hash, /^[a-f0-9]{16}$/)
    assert.equal(greeting.locations[0].component, "Greeting")
    assert.equal(greeting.locations[0].file, "src/app.tsx")
    assert.ok(greeting.locations[0].line)
    const store = new ProjectStore(f.config)
    await store.project()
    const initial = await store.locale("de")
    const saved = await store.save({
      locale: "de",
      hash: greeting.hash,
      value: greeting.source,
      revision: initial.revision,
      reviewed: true,
    })
    assert.deepEqual(saved.catalog[greeting.hash], greeting.source)
    const content = await readFile(resolve(f.root, "src/app.tsx"), "utf8")
    await writeFile(resolve(f.root, "src/app.tsx"), `${content}\n// External source edit\n`)
    await assert.rejects(
      store.save({ locale: "de", hash: greeting.hash, value: greeting.source, revision: saved.revision, reviewed: true }),
      /Source files changed/
    )
  } finally {
    globalThis.fetch = originalFetch
    process.chdir(cwd)
  }
})
