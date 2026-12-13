import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement, useState, act } from "react"
import { browserDom } from "./dom-helpers.js"
import type { Entry, Json } from "../src/shared/types.js"

test("inline editor supports Ctrl+Space, arrow navigation, Enter, Escape, and clickable variables", async () => {
  const browser = browserDom()
  const { window } = browser
  const { createRoot } = await import("react-dom/client")
  const { RichMessageEditor } = await import("../src/client/components/rich-message-editor.js")
  const container = window.document.getElementById("root")
  assert.ok(container)
  const root = createRoot(container)
  const entry: Entry = {
    hash: "test",
    format: "JSX",
    locations: [],
    source: ["Hello ", { i: 1, k: "first", v: "v" }, " and ", { i: 2, k: "second", v: "v" }],
  }
  let latest: Json = []
  const errors: string[] = []
  function Harness() {
    const [value, setValue] = useState<Json>([])
    return createElement(RichMessageEditor, {
      entry,
      value,
      label: "German translation",
      onChange: (next) => {
        latest = next
        setValue(next)
      },
      onError: (message) => {
        if (message) errors.push(message)
      },
    })
  }
  async function key(key: string, ctrlKey = false, code = key) {
    const input = window.document.querySelector<HTMLElement>('[role="textbox"]')
    assert.ok(input)
    await act(async () => {
      input.dispatchEvent(new window.KeyboardEvent("keydown", { key, code, ctrlKey, bubbles: true, cancelable: true }))
      await new Promise<void>((ready) => window.requestAnimationFrame(() => ready()))
    })
  }
  try {
    await act(async () => root.render(createElement(Harness)))
    assert.ok(window.document.querySelector('[role="textbox"]'))
    assert.ok(window.document.querySelector('fieldset[aria-label="Available variables and elements"]'))
    assert.equal(window.document.querySelectorAll("textarea").length, 0)
    await key(" ", true, "Space")
    assert.equal(window.document.querySelectorAll('[role="option"]').length, 2)
    await key("ArrowDown")
    const selected = window.document.querySelector('[role="option"][aria-selected="true"]')
    assert.ok(selected?.textContent)
    assert.match(selected.textContent, /second/)
    await key("Enter")
    assert.deepEqual(latest, [{ i: 2, k: "second", v: "v" }])
    assert.equal(window.document.querySelectorAll("[data-gt-token]").length, 1)
    const first = window.document.querySelector<HTMLButtonElement>('.variable-palette button[title="Insert or select first"]')
    assert.ok(first)
    await act(async () => {
      first.click()
      await new Promise<void>((ready) => window.requestAnimationFrame(() => ready()))
    })
    assert.equal(window.document.querySelectorAll("[data-gt-token]").length, 2)
    await act(async () => {
      first.click()
      await new Promise<void>((ready) => window.requestAnimationFrame(() => ready()))
    })
    assert.equal(
      window.document.querySelectorAll("[data-gt-token]").length,
      2,
      "Clicking an existing JSX identity selects rather than duplicates it"
    )
    await key(" ", true, "Space")
    assert.ok(window.document.querySelector('[role="listbox"]'))
    await key("Escape")
    assert.equal(window.document.querySelector('[role="listbox"]'), null)
    assert.deepEqual(errors, [])
  } finally {
    await act(async () => root.unmount())
    await new Promise((ready) => setTimeout(ready, 10))
    browser.cleanup()
  }
})

test("resize handles support keyboard minimums and pointer dragging", async () => {
  const browser = browserDom()
  const { window } = browser
  const { createRoot } = await import("react-dom/client")
  const { PanelResize } = await import("../src/client/components/panel-resize.js")
  const container = window.document.getElementById("root")
  assert.ok(container)
  const root = createRoot(container)
  function Harness() {
    const [width, setWidth] = useState(248)
    return createElement(PanelResize, {
      label: "Resize source explorer",
      value: width,
      min: 180,
      max: 500,
      onChange: (value) => setWidth(Math.max(180, Math.min(500, value))),
      onReset: () => setWidth(248),
    })
  }
  try {
    await act(async () => root.render(createElement(Harness)))
    const handle = window.document.querySelector<HTMLElement>('hr[aria-label="Resize source explorer"]')
    assert.ok(handle)
    assert.equal(handle.getAttribute("aria-orientation"), "vertical")
    assert.equal(handle.tabIndex, 0)
    await act(async () => {
      handle.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }))
    })
    assert.equal(handle.getAttribute("aria-valuenow"), "180")
    await act(async () => {
      handle.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }))
    })
    assert.equal(handle.getAttribute("aria-valuenow"), "180")
    await act(async () => {
      handle.dispatchEvent(
        new window.PointerEvent("pointerdown", { pointerId: 1, button: 0, clientX: 100, bubbles: true, cancelable: true })
      )
      handle.dispatchEvent(new window.PointerEvent("pointermove", { pointerId: 1, clientX: 200, bubbles: true }))
      handle.dispatchEvent(new window.PointerEvent("pointerup", { pointerId: 1, clientX: 200, bubbles: true }))
    })
    assert.equal(handle.getAttribute("aria-valuenow"), "280")
  } finally {
    await act(async () => root.unmount())
    browser.cleanup()
  }
})
