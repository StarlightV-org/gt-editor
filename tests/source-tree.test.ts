import assert from "node:assert/strict"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { resolve } from "node:path"
import { test } from "node:test"
import { SourceTree } from "../src/client/components/source-tree.js"
import { parseGitStatus } from "../src/server/git.js"
import type { Entry } from "../src/shared/types.js"
import { browserDom } from "./dom-helpers.js"

test("source tree colors file labels, icons, components, and badges by Git status", () => {
  const browser = browserDom()
  try {
    const statuses = [
      ["untracked", "new"], ["added", "new"], ["modified", "modified"],
      ["renamed", "renamed"], ["deleted", "deleted"], ["conflicted", "conflicted"],
      ["both-added", "conflicted"], ["clean", undefined],
    ] as const
    const entries: Entry[] = statuses.map(([name]) => ({
      hash: name, source: name, format: "ICU",
      locations: [{ file: `src/${name}.ts`, component: `${name}Component` }],
    }))
    const repo = resolve("repo")
    const git = {
      available: true,
      files: parseGitStatus(
        "?? src/untracked.ts\0A  src/added.ts\0 M src/modified.ts\0R  src/renamed.ts\0src/old.ts\0 D src/deleted.ts\0UU src/conflicted.ts\0AA src/both-added.ts\0",
        repo, repo
      ),
    }
    browser.window.document.body.innerHTML = renderToStaticMarkup(createElement(SourceTree, {
      entries, git, scope: { file: "src/modified.ts" }, onSelect: () => undefined,
    }))
    for (const [name, status] of statuses) {
      const file = browser.window.document.querySelector(`button[title="src/${name}.ts"]`)
      assert.ok(file)
      const summary = file.closest("summary")
      assert.ok(summary)
      assert.equal(summary.getAttribute("data-git-status"), status ?? null)
      const details = summary.parentElement
      assert.ok(details)
      const component = [...details.querySelectorAll("span")].find((item) => item.textContent === `${name}Component`)
      assert.ok(component)
      assert.equal(component.getAttribute("data-git-status"), status ?? null)
      assert.equal(details.querySelector("button svg")?.getAttribute("data-git-status"), status ?? null)
      assert.equal(!!summary.querySelector(".git-status"), !!status)
    }
    browser.window.document.body.innerHTML = renderToStaticMarkup(createElement(SourceTree, {
      entries, git: { ...git, available: false }, onSelect: () => undefined,
    }))
    assert.equal(browser.window.document.querySelectorAll("[data-git-status], .git-status").length, 0)
  } finally {
    browser.cleanup()
  }
})
