import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import { access, writeFile } from "node:fs/promises"
import { fixture } from "./helpers.js"
import { ProjectStore } from "../src/server/store.js"

test("CLI starts for a project, exposes the authenticated local API, and shuts down", { timeout: 20_000 }, async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  await writeFile(resolve(f.root, "src/labels.ts"), 'import { msg } from "gt-node"; export const label = msg("Local only");')
  const root = fileURLToPath(new URL("../", import.meta.url))
  const child = spawn(process.execPath, ["--import", "tsx", resolve(root, "src/server/cli.ts"), f.root, "--no-open"], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
  })
  t.after(() => {
    if (child.exitCode === null) child.kill()
  })
  let output = ""
  const started = new Promise<string>((ready, reject) => {
    const accept = (data: Buffer) => {
      output += data.toString()
      const url = output.match(/http:\/\/127\.0\.0\.1:\d+\/#token=[A-Za-z0-9_-]+/)?.[0]
      if (url) ready(url)
    }
    child.stdout.on("data", accept)
    child.stderr.on("data", accept)
    child.on("error", reject)
    child.on("exit", (code) => reject(new Error(`CLI exited before starting (${code}): ${output}`)))
  })
  const url = new URL(await started)
  const token = new URLSearchParams(url.hash.slice(1)).get("token")
  const response = await fetch(`${url.origin}/api/project`, { headers: { Authorization: `Bearer ${token}` } })
  assert.equal(response.status, 200)
  const project = await response.json()
  assert.equal(project.entries.length, 1)
  assert.equal(project.entries[0].source, "Local only")
  assert.match(output, /gt-editor running: http:\/\/127\.0\.0\.1:/)
  assert.match(output, /Project: editor-fixture - 1 Message/)
  assert.doesNotMatch(output, /Scanning GT messages/)
  assert.doesNotMatch(output, /Loaded project/)
  child.kill("SIGTERM")
  await once(child, "exit")
})

async function checkReviewed(project: string, verbose = false) {
  const root = fileURLToPath(new URL("../", import.meta.url))
  const child = spawn(
    process.execPath,
    ["--import", "tsx", resolve(root, "src/server/cli.ts"), project, "--check-reviewed", "--dev", ...(verbose ? ["-v"] : [])],
    { cwd: root, stdio: ["ignore", "pipe", "pipe"] }
  )
  let output = ""
  child.stdout.on("data", (data: Buffer) => { output += data.toString() })
  child.stderr.on("data", (data: Buffer) => { output += data.toString() })
  const [code] = await once(child, "close")
  assert.doesNotMatch(output, /gt-editor running:|#token=|Scanning GT messages/)
  return { code, output }
}

test("review check fails for missing reviews without starting the editor or writing metadata", { timeout: 20_000 }, async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  await writeFile(resolve(f.root, "src/labels.ts"), 'import { msg } from "gt-node"; export const label = msg("Local only");')
  const result = await checkReviewed(f.root)
  assert.equal(result.code, 1)
  assert.match(result.output, /de: 1 unreviewed translations/)
  assert.match(result.output, /fr: 1 unreviewed translations/)
  await assert.rejects(access(resolve(f.root, ".gt-editor")))
})

test("review check passes for all reviewed locales and fails for changed translations or sources", { timeout: 30_000 }, async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  const source = resolve(f.root, "src/labels.ts")
  await writeFile(source, 'import { msg } from "gt-node"; export const label = msg("Local only");')
  const store = new ProjectStore(f.config)
  const cwd = process.cwd()
  const project = await (async () => {
    process.chdir(f.root)
    try {
      return await store.project()
    } finally {
      process.chdir(cwd)
    }
  })()
  const entry = project.entries[0]
  for (const locale of f.config.locales) {
    const snapshot = await store.locale(locale)
    await store.save({ locale, hash: entry.hash, value: entry.source, revision: snapshot.revision, reviewed: true })
  }
  const result = await checkReviewed(f.root)
  assert.equal(result.code, 0)
  assert.match(result.output, /All translations are reviewed/)
  assert.doesNotMatch(result.output, /Checked de:/)
  const verbose = await checkReviewed(f.root, true)
  assert.equal(verbose.code, 0)
  assert.match(verbose.output, /Loaded project editor-fixture: 1 messages/)
  assert.match(verbose.output, /Checked de: 1\/1 translations reviewed/)
  await writeFile(resolve(f.root, "translations/de.json"), JSON.stringify({ [entry.hash]: "Changed" }))
  assert.equal((await checkReviewed(f.root)).code, 1)
  await writeFile(source, 'import { msg } from "gt-node"; export const label = msg("Updated source");')
  const changed = await checkReviewed(f.root)
  assert.equal(changed.code, 1)
  assert.match(changed.output, /fr: 1 unreviewed translations/)
})

test("review check passes for an empty project and fails for invalid configuration", { timeout: 20_000 }, async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  assert.equal((await checkReviewed(f.root)).code, 0)
  await writeFile(resolve(f.root, "gt.config.json"), "{}")
  assert.equal((await checkReviewed(f.root)).code, 1)
})
