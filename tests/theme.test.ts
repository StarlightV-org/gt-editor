import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"

test("neutral theme mixes avoid polar hue interpolation and translucent OKLCH borders", async () => {
  const styles = await readFile(new URL("../src/client/styles.css", import.meta.url), "utf8")
  const button = await readFile(new URL("../src/client/components/ui/button.tsx", import.meta.url), "utf8")

  // Chromium can tint powerless OKLCH hues red during rendering.
  assert.doesNotMatch(styles, /color-mix\(in oklch,/)
  assert.doesNotMatch(button, /color-mix\(in_oklch,/)
  for (const token of ["border", "input", "sidebar-border"]) {
    assert.match(styles, new RegExp(`--${token}: rgb\\(255 255 255 / (10|15)%\\)`))
  }
  // Error colors remain distinct from the neutral border tokens.
  assert.match(styles, /--destructive: oklch\(0\.704 0\.191 22\.216\)/)
})
