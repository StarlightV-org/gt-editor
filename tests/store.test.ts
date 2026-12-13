import assert from "node:assert/strict"
import { readFile, symlink, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { test } from "node:test"
import { confinedPath, loadConfig } from "../src/server/config.js"
import { ProjectStore } from "../src/server/store.js"
import { fixture } from "./helpers.js"

test("saving creates compatible JSON, retains other entries, backs up, and stores review state separately", async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  const store = new ProjectStore(f.config, async () => f.snapshot)
  const initial = await store.locale("de")
  const next = await store.save({
    locale: "de",
    hash: "greeting",
    value: "Hallo, {name}",
    revision: initial.revision,
    reviewed: true,
  })
  assert.equal(next.catalog.greeting, "Hallo, {name}")
  assert.equal(next.catalog.legacy, "Keep this translation")
  assert.deepEqual(next.reviewed, ["greeting"])
  assert.deepEqual(JSON.parse(await readFile(resolve(f.root, ".gt-editor/backups/de.json"), "utf8")), {
    legacy: "Keep this translation",
  })
  assert.equal(Object.hasOwn(JSON.parse(await readFile(resolve(f.root, "translations/de.json"), "utf8")), "reviewed"), false)
  assert.notEqual(next.revision, initial.revision)
})

test("stale revisions and concurrent saves cannot overwrite a newer catalog", async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  const store = new ProjectStore(f.config, async () => f.snapshot)
  const initial = await store.locale("de")
  const request = { locale: "de", hash: "plain", value: "Speichern", revision: initial.revision, reviewed: false }
  const result = await Promise.allSettled([store.save(request), store.save({ ...request, value: "Overwrite" })])
  assert.equal(result.filter((item) => item.status === "fulfilled").length, 1)
  assert.match(String((result.find((item) => item.status === "rejected") as PromiseRejectedResult).reason), /changed/)
  assert.equal((await store.locale("de")).catalog.plain, "Speichern")
})

test("external edits are detected and are not overwritten", async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  const store = new ProjectStore(f.config, async () => f.snapshot)
  const initial = await store.locale("de")
  await writeFile(resolve(f.root, "translations/de.json"), '{"external":"Edited elsewhere"}')
  await assert.rejects(
    store.save({ locale: "de", hash: "plain", value: "Save", revision: initial.revision, reviewed: false }),
    /changed/
  )
  assert.equal((await store.locale("de")).catalog.external, "Edited elsewhere")
})

test("new locales can be created, while the source locale and unknown hashes are read-only", async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  const store = new ProjectStore(f.config, async () => f.snapshot)
  const initial = await store.locale("fr")
  const next = await store.save({
    locale: "fr",
    hash: "plain",
    value: "Enregistrer",
    revision: initial.revision,
    reviewed: false,
  })
  assert.equal(next.catalog.plain, "Enregistrer")
  await assert.rejects(store.locale("en"), /read-only/)
  await assert.rejects(store.locale("../../escape"), /read-only/)
  await assert.rejects(
    store.save({ locale: "de", hash: "unknown", value: "x", revision: "", reviewed: false }),
    /Unknown message/
  )
})

test("invalid translations never touch the catalog", async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  const store = new ProjectStore(f.config, async () => f.snapshot)
  const initial = await store.locale("de")
  await assert.rejects(
    store.save({ locale: "de", hash: "greeting", value: "Hallo", revision: initial.revision, reviewed: false }),
    /variables/
  )
  assert.equal((await store.locale("de")).revision, initial.revision)
})

test("review state is invalidated when an external tool changes the translation", async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  const store = new ProjectStore(f.config, async () => f.snapshot)
  const initial = await store.locale("de")
  await store.save({ locale: "de", hash: "plain", value: "Save", revision: initial.revision, reviewed: true })
  await writeFile(resolve(f.root, "translations/de.json"), '{"plain":"Speichern"}')
  assert.deepEqual((await store.locale("de")).reviewed, [])
})

test("catalog paths cannot escape through .. or a directory symlink", async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  const outside = await fixture()
  t.after(outside.cleanup)
  await assert.rejects(confinedPath(f.root, "../outside.json"), /inside/)
  try {
    await symlink(outside.root, resolve(f.root, "linked"), process.platform === "win32" ? "junction" : "dir")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EPERM") {
      t.skip("Symlink creation is not permitted.")
      return
    }
    throw error
  }
  await assert.rejects(confinedPath(f.root, "linked/target.json"), /symlink/)
  await writeFile(resolve(f.root, "invalid.config.json"), '{"locales":["de"],"files":{"gt":{"output":"../[locale].json"}}}')
  await assert.rejects(loadConfig(f.root, "invalid.config.json"), /inside/)
})
