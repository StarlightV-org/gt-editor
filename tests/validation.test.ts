import assert from "node:assert/strict"
import { test } from "node:test"
import { validateTranslation } from "../src/shared/validation.js"
import { icuBranches, previewIcu } from "../src/shared/icu.js"
import type { Json } from "../src/shared/types.js"

test("ICU variables cannot be dropped, renamed, or changed to another format", () => {
  const entry = { source: "Hello, {name}", format: "ICU" as const }
  assert.deepEqual(validateTranslation(entry, "Hallo, {name}"), [])
  assert.ok(validateTranslation(entry, "Hallo").length)
  assert.ok(validateTranslation(entry, "Hallo, {user}").length)
  assert.ok(validateTranslation(entry, "Hallo, {name, number}").length)
  assert.ok(validateTranslation(entry, "Hallo, {name").length)
})

test("plural categories can adapt to a locale but must retain other and exact branches", () => {
  const entry = { source: "{count, plural, =0 {None} one {# item} other {# items}}", format: "ICU" as const }
  assert.deepEqual(validateTranslation(entry, "{count, plural, =0 {Keine} few {# Dinge} other {# Dinge}}"), [])
  assert.ok(validateTranslation(entry, "{count, plural, one {Ein Ding}}").length)
  assert.ok(validateTranslation(entry, "{count, plural, other {# Dinge}}").length)
})

test("JSX variables and metadata survive text changes and reordering", () => {
  const source: Json = ["Hello ", { t: "strong", i: 1, c: [{ k: "name", v: "v", i: 2 }] }, "!"]
  const entry = { source, format: "JSX" as const }
  assert.deepEqual(validateTranslation(entry, [{ t: "strong", i: 1, c: [{ k: "name", v: "v", i: 2 }] }, ", hallo!"]), [])
  assert.ok(validateTranslation(entry, ["Hallo!"]).length)
  assert.ok(validateTranslation(entry, ["Hallo ", { t: "strong", i: 1, c: [{ k: "user", v: "v", i: 2 }] }]).length)
  assert.ok(validateTranslation(entry, ["Hallo ", { t: "script", i: 1, c: [{ k: "name", v: "v", i: 2 }] }]).length)
  assert.ok(validateTranslation(entry, ["Hallo ", { t: "strong", i: 1, c: [{ k: "name", v: "v", i: 2 }], unsafe: true }]).length)
})

test("JSX branching metadata remains protected while branch text is editable", () => {
  const entry = { source: { i: 1, d: { b: { one: "One", other: "Many" } } }, format: "JSX" as const }
  assert.deepEqual(validateTranslation(entry, { i: 1, d: { b: { one: "Eins", other: "Viele" } } }), [])
  assert.ok(validateTranslation(entry, { i: 1, d: { b: { one: "Eins" } } }).length)
})

test("ICU branch offsets edit only branch contents", () => {
  const message = "Wait {count, plural, one {# second} other {# seconds}}."
  const branches = icuBranches(message)
  assert.deepEqual(
    branches.map((item) => item.text),
    ["# second", "# seconds"]
  )
  const branch = branches[0]
  assert.equal(
    `${message.slice(0, branch.start)}# Sekunde${message.slice(branch.end)}`,
    "Wait {count, plural, one {# Sekunde} other {# seconds}}."
  )
  assert.equal(previewIcu(message, "en", { count: "1" }), "Wait 1 second.")
  assert.equal(previewIcu(message, "en", { count: "2" }), "Wait 2 seconds.")
})
