import assert from "node:assert/strict"
import { test } from "node:test"
import {
  clampPanel,
  DEFAULT_WIDTHS,
  panelMaximum,
  DETAIL_MIN,
  SOURCE_MIN,
  MESSAGES_MIN,
  HANDLE_WIDTH,
} from "../src/shared/layout.js"
import { browserCommand } from "../src/server/browser.js"

test("sidebars have pixel minimums and reserve room for the translation pane", () => {
  assert.equal(clampPanel("source", 5, 800), SOURCE_MIN)
  assert.equal(clampPanel("messages", 0, 800), MESSAGES_MIN)
  const maximum = panelMaximum("source", 1200, DEFAULT_WIDTHS, true)
  assert.equal(clampPanel("source", 5000, maximum) + DEFAULT_WIDTHS.messages + DETAIL_MIN + HANDLE_WIDTH * 2, 1200)
  assert.equal(panelMaximum("messages", 900, DEFAULT_WIDTHS, false), 900 - DETAIL_MIN - HANDLE_WIDTH)
  assert.equal(clampPanel("source", NaN, 800), DEFAULT_WIDTHS.source)
})

test("browser launch commands pass the local URL directly without a shell", () => {
  const url = "http://127.0.0.1:1234/#token=local-session"
  assert.deepEqual(browserCommand(url, "win32"), ["rundll32.exe", ["url.dll,FileProtocolHandler", url]])
  assert.deepEqual(browserCommand(url, "darwin"), ["open", [url]])
  assert.deepEqual(browserCommand(url, "linux"), ["xdg-open", [url]])
})
