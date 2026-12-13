import assert from "node:assert/strict"
import { test } from "node:test"
import { createRichMessage, completionItems } from "../src/client/lib/rich-message.js"
import { validateTranslation } from "../src/shared/validation.js"
import type { Json } from "../src/shared/types.js"

test("one rich document round-trips GT text, variables, nested markup, and branch metadata", () => {
  const messages: Json[] = [
    "Plain text\nwith another line",
    ["Für ", { i: 1, k: "hostname", v: "v" }, " nicht erneut fragen"],
    ["Hi ", { t: "strong", i: 1, c: [{ k: "name", v: "v", i: 2 }] }, "!"],
    { t: "em", i: 1, c: "nested text" },
    { i: 1, d: { b: { one: "One", other: ["Many ", { i: 2, k: "value", v: "v" }] } } },
    ["", { i: 1, k: "value", v: "v" }, ""],
  ]
  for (const source of messages) {
    const entry = { source, format: "JSX" as const }
    const codec = createRichMessage(entry, source)
    const decoded = codec.decode(codec.doc)
    // Empty string fragments can be merged/omitted by the rich editor.
    assert.deepEqual(validateTranslation(entry, decoded), [])
    if (!Array.isArray(source) || source[0] !== "") assert.deepEqual(decoded, source)
  }
})

test("the rich codec preserves ICU expressions, escaping, formats, and plural text exactly", () => {
  for (const source of [
    "Hello {name}!",
    "You're here, {name}.",
    "A quoted '{' brace and '' quote with {value, number}.",
    "{count, plural, one {# item for {name}} other {# items for {name}}}",
    "{mode, select, yes {Yes {name}} other {No}}\nThen {date, date, short}",
  ]) {
    const codec = createRichMessage({ source, format: "ICU" }, source)
    assert.equal(codec.decode(codec.doc), source)
    assert.ok(codec.palette.length)
  }
})

test("text edits and reordering inline variables preserve GT node identities", () => {
  const source: Json = ["Hello ", { i: 1, k: "name", v: "v" }, "!"]
  const entry = { source, format: "JSX" as const }
  const codec = createRichMessage(entry, source)
  const paragraph = codec.doc.content?.[0]
  assert.ok(paragraph?.content)
  paragraph.content[0].text = "Hallo "
  assert.deepEqual(codec.decode(codec.doc), ["Hallo ", { i: 1, k: "name", v: "v" }, "!"])
  paragraph.content = [paragraph.content[1], { type: "text", text: ", hallo!" }]
  const translated = codec.decode(codec.doc)
  assert.deepEqual(translated, [{ i: 1, k: "name", v: "v" }, ", hallo!"])
  assert.deepEqual(validateTranslation(entry, translated), [])
})

test("unknown tokens and broken element boundaries cannot serialize to a catalog", () => {
  const codec = createRichMessage({ source: { t: "strong", i: 1, c: "Hello" }, format: "JSX" }, { t: "strong", i: 1, c: "Hallo" })
  const document = structuredClone(codec.doc)
  const paragraph = document.content?.[0]
  assert.ok(paragraph?.content)
  paragraph.content.pop()
  assert.throws(() => codec.decode(document), /closing/)
  paragraph.content = [{ type: "gtToken", attrs: { id: "injected" } }]
  assert.throws(() => codec.decode(document), /Unknown variable/)
})

test("autocomplete offers source variables even after they were deleted from a translation", () => {
  const source: Json = ["Hi ", { i: 1, k: "hostname", v: "v" }, { i: 2, k: "email", v: "v" }]
  const codec = createRichMessage({ source, format: "JSX" }, ["Hallo"])
  assert.deepEqual(
    codec.palette.map((item) => item.label),
    ["hostname", "email"]
  )
  assert.equal(completionItems(codec.palette, "{HOST")[0].label, "hostname")
  assert.deepEqual(completionItems(codec.palette, "not-present"), [])
  const paragraph = codec.doc.content?.[0]
  assert.ok(paragraph?.content)
  paragraph.content.push(...codec.palette[0].content)
  assert.deepEqual(codec.decode(codec.doc), ["Hallo", { i: 1, k: "hostname", v: "v" }])
})
