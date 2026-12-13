import assert from "node:assert/strict"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { test } from "node:test"
import { MessagePreview, MessageTree } from "../src/client/components/message-tree.js"
import { EditorNotices } from "../src/client/components/editor-notices.js"
import { Field, FieldError, FieldLabel } from "../src/client/components/ui/field.js"

test("the JSX preview renders formatting and variable chips without mounting arbitrary components", () => {
  const html = renderToStaticMarkup(
    createElement(MessagePreview, {
      value: ["Hello ", { t: "strong", i: 1, c: [{ k: "name", v: "v", i: 2 }] }, "!"],
    })
  )
  assert.match(html, /<strong>/)
  assert.match(html, /\{name\}/)
  assert.match(html, /preview-variable/)
  const unsafe = renderToStaticMarkup(
    createElement(MessagePreview, {
      value: { t: "script", i: 1, props: { onClick: "dangerous" }, c: "<script>alert(1)</script>" },
    })
  )
  assert.doesNotMatch(unsafe, /<script>|onClick=/)
  assert.match(unsafe, /&lt;script&gt;/)
})

test("an empty notices section does not render a stray zero", () => {
  assert.equal(renderToStaticMarkup(createElement(EditorNotices, { error: "", warnings: [] })), "")
  assert.match(renderToStaticMarkup(createElement(EditorNotices, { error: "", warnings: ["Check source"] })), /Check source/)
})

test("the structured source view shows protected variables and nested element identities", () => {
  const html = renderToStaticMarkup(
    createElement(MessageTree, {
      value: ["Hi ", { t: "em", i: 1, c: { i: 2, k: "user", v: "v" } }],
    })
  )
  assert.match(html, /user/)
  assert.match(html, /variable/)
  assert.match(html, /node 1/)
  assert.doesNotMatch(html, /textarea/)
})

test("fields use semantic groups, forward label associations, and deduplicate errors", () => {
  const html = renderToStaticMarkup(
    createElement(
      Field,
      {},
      createElement(FieldLabel, { htmlFor: "translation" }, "Translation"),
      createElement("textarea", { id: "translation" }),
      createElement(FieldError, { errors: [{ message: "Required" }, { message: "Required" }, { message: "Invalid" }] })
    )
  )
  assert.match(html, /<fieldset/)
  assert.match(html, /<label[^>]*for="translation"[^>]*>Translation<\/label>/)
  assert.equal((html.match(/<li>Required<\/li>/g) ?? []).length, 1)
  assert.match(html, /<li>Invalid<\/li>/)
})
