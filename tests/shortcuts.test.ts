import assert from "node:assert/strict"
import { test } from "node:test"
import { act, createElement } from "react"
import { browserDom } from "./dom-helpers.js"
import type { LocaleSnapshot, ProjectSnapshot, SaveRequest } from "../src/shared/types.js"

test("review shortcut respects text fields and save-all handles languages, revisions, and failures", async () => {
  const browser = browserDom()
  const { window } = browser
  const scrolled: { element: HTMLElement; options?: ScrollIntoViewOptions | boolean }[] = []
  window.HTMLElement.prototype.scrollIntoView = function (options) {
    scrolled.push({ element: this, options })
  }
  const globals = new Map<string, PropertyDescriptor | undefined>()
  for (const [key, value] of Object.entries({
    sessionStorage: window.sessionStorage,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
  })) {
    globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  const { api } = await import("../src/client/api.js")
  const original = { ...api }
  const project: ProjectSnapshot = {
    name: "shortcuts", root: "/", defaultLocale: "en", locales: ["de", "fr"],
    output: "translations/[locale].json", warnings: [], extractorVersion: "test",
    entries: [
      { hash: "first", source: "First", format: "ICU", locations: [] },
      { hash: "second", source: "Second", format: "ICU", locations: [] },
    ],
  }
  const catalogs: Record<string, LocaleSnapshot> = Object.fromEntries(
    project.locales.map((locale) => [locale, { locale, catalog: {}, reviewed: [], revision: `${locale}-0` }])
  )
  const saves: SaveRequest[] = []
  let fail = false
  api.project = async () => project
  api.locale = async (locale) => catalogs[locale]
  api.save = async (request) => {
    if (fail && request.locale === "fr") throw new Error("Conflict")
    assert.equal(request.revision, catalogs[request.locale].revision)
    saves.push(request)
    const previous = catalogs[request.locale]
    catalogs[request.locale] = {
      ...previous,
      catalog: { ...previous.catalog, [request.hash]: request.value },
      reviewed: [...new Set([...previous.reviewed, request.hash])],
      revision: `${request.locale}-${saves.length}`,
    }
    return catalogs[request.locale]
  }
  const { App } = await import("../src/client/app.js")
  const { createRoot } = await import("react-dom/client")
  const container = window.document.getElementById("root")
  assert.ok(container)
  const root = createRoot(container)
  const rows = () => [...window.document.querySelectorAll<HTMLButtonElement>(".message-row")]
  async function key(target: EventTarget, code: string, shiftKey = false, repeat = false) {
    await act(async () => {
      target.dispatchEvent(new window.KeyboardEvent("keydown", {
        key: code === "Space" ? " " : "s", code, ctrlKey: true, shiftKey, repeat, bubbles: true, cancelable: true,
      }))
    })
  }
  try {
    await act(async () => root.render(createElement(App)))
    assert.equal(rows().length, 2)
    const search = window.document.querySelector<HTMLInputElement>('input[aria-label^="Search"]')
    assert.ok(search)
    await key(search, "Space")
    const textbox = window.document.querySelector<HTMLElement>('[role="textbox"]')
    assert.ok(textbox)
    await key(textbox, "Space")
    assert.equal(window.document.querySelectorAll(".message-row .text-primary").length, 0)
    assert.equal(rows()[0].getAttribute("aria-pressed"), "true")
    await key(window, "Space", false, true)
    assert.equal(window.document.querySelectorAll(".message-row .text-primary").length, 0)
    scrolled.length = 0
    await key(window, "Space")
    assert.equal(rows()[1].getAttribute("aria-pressed"), "true")
    const activeScroll = scrolled.find((item) => item.element === rows()[1])
    assert.ok(activeScroll, "Reviewing scrolls the next active message into view")
    assert.deepEqual(activeScroll.options, { block: "nearest", inline: "nearest" })
    await key(window, "Space")
    assert.equal(rows()[1].getAttribute("aria-pressed"), "true", "Stay on the last message")
    assert.equal(saves.length, 0, "Reviewing creates drafts without saving")
    const language = window.document.querySelector<HTMLSelectElement>('[aria-label="Target language"]')
    assert.ok(language)
    await act(async () => {
      language.value = "fr"
      language.dispatchEvent(new window.Event("change", { bubbles: true }))
    })
    await key(window, "Space")
    fail = true
    await key(window, "KeyS", true)
    assert.deepEqual(saves.map((item) => `${item.locale}/${item.hash}`), ["de/first", "de/second"])
    assert.match(window.document.body.textContent ?? "", /1 unsaved/)
    assert.match(window.document.body.textContent ?? "", /Saved 2 drafts. Conflict/)
    fail = false
    await key(window, "KeyS", true)
    assert.equal(saves.length, 3)
    assert.equal(saves[2].locale, "fr")
    assert.ok(saves.every((item) => item.reviewed))
    assert.doesNotMatch(window.document.body.textContent ?? "", /\d unsaved/)
    assert.match(window.document.body.textContent ?? "", /Saved 1 draft/)
  } finally {
    await act(async () => root.unmount())
    await new Promise((ready) => setTimeout(ready, 10))
    Object.assign(api, original)
    for (const [key, descriptor] of globals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else Reflect.deleteProperty(globalThis, key)
    }
    browser.cleanup()
  }
})
