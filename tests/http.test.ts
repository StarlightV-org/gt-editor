import assert from "node:assert/strict"
import { once } from "node:events"
import { writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { get } from "node:http"
import { test } from "node:test"
import { createEditorServer } from "../src/server/http.js"
import { ProjectStore } from "../src/server/store.js"
import { fixture } from "./helpers.js"

test("local HTTP API requires the session token, validates origin, and saves through the store", async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  await writeFile(resolve(f.root, "index.html"), "<!doctype html><title>GT Editor test</title>")
  const store = new ProjectStore(f.config, async () => f.snapshot)
  const logs: string[] = []
  const server = createEditorServer({ token: "test-token", store, staticRoot: f.root, debug: (message) => logs.push(message) })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  const address = server.address()
  assert.ok(address && typeof address !== "string")
  const url = `http://127.0.0.1:${address.port}`
  const headers = { Authorization: "Bearer test-token" }
  assert.equal((await fetch(`${url}/api/project`)).status, 401)
  assert.equal((await fetch(`${url}/api/project`, { headers: { Authorization: "Bearer wrong" } })).status, 401)
  assert.equal((await fetch(`${url}/api/project`, { headers: { ...headers, Origin: "https://evil.example" } })).status, 403)
  const hostileHostStatus = await new Promise<number | undefined>((resolve, reject) => {
    get(`${url}/api/project`, { headers: { ...headers, Host: "evil.example" } }, (response) => {
      response.resume()
      resolve(response.statusCode)
    }).on("error", reject)
  })
  assert.equal(hostileHostStatus, 403)
  const page = await fetch(url)
  assert.equal(page.status, 200)
  assert.ok(page.headers.get("content-security-policy")?.includes("frame-ancestors 'none'"))
  const project = await (await fetch(`${url}/api/project`, { headers })).json()
  assert.equal(project.name, "editor-fixture")
  const initial = await (await fetch(`${url}/api/locale?locale=de`, { headers })).json()
  const save = await fetch(`${url}/api/save`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ locale: "de", hash: "plain", value: "Speichern", revision: initial.revision, reviewed: true }),
  })
  assert.equal(save.status, 200)
  assert.equal((await save.json()).catalog.plain, "Speichern")
  assert.equal((await fetch(`${url}/api/save`, { method: "POST", headers, body: "{}" })).status, 415)
  assert.equal((await fetch(`${url}/api/rescan`, { method: "POST", headers })).status, 200)
  assert.ok(logs.includes("Saved translation de/plain: reviewed=true"))
  assert.ok(logs.includes("Loaded catalog de: 0 reviewed messages"))
  assert.ok(logs.includes("Rescanned project: 3 messages"))
  assert.ok(logs.some((message) => message.startsWith("Request failed (415):")))
  assert.ok(logs.every((message) => !message.includes("test-token") && !message.includes("Speichern")))
})
