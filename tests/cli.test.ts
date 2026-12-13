import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { test } from "node:test"
import { writeFile } from "node:fs/promises"
import { fixture } from "./helpers.js"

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
  child.kill("SIGTERM")
  await once(child, "exit")
})
