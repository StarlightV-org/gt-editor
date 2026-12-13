import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { test } from "node:test"
import { parseGitStatus, readGitStatus } from "../src/server/git.js"
import { filterSourceFiles } from "../src/shared/source-files.js"
import { fixture } from "./helpers.js"
import type { Entry } from "../src/shared/types.js"

test("porcelain parsing handles spaces, renames, additions, and project subdirectories", () => {
  const repo = resolve("repository")
  const project = resolve(repo, "app")
  const status = parseGitStatus(
    " M app/changed file.ts\0?? app/new.ts\0A  app/staged.ts\0R  app/renamed.ts\0app/old.ts\0 M other/outside.ts\0",
    repo,
    project
  )
  assert.equal(status["changed file.ts"].kind, "changed")
  assert.equal(status["new.ts"].code, "U")
  assert.equal(status["staged.ts"].kind, "new")
  assert.equal(status["renamed.ts"].code, "R")
  assert.equal(Object.keys(status).length, 4)
})

test("changed/new source filters combine as a union and also filter shared-message locations", () => {
  const entries: Entry[] = [
    {
      hash: "shared",
      format: "ICU",
      source: "Hello",
      locations: [
        { file: "a.ts", component: "A" },
        { file: "new.ts", component: "N" },
      ],
    },
    { hash: "modified", format: "ICU", source: "Save", locations: [{ file: "modified.ts", component: "M" }] },
  ]
  const git = { available: true, files: parseGitStatus("?? new.ts\0 M modified.ts\0", resolve("repo"), resolve("repo")) }
  assert.deepEqual(filterSourceFiles(entries, git, false, false), entries)
  assert.deepEqual(
    filterSourceFiles(entries, git, true, false).map((entry) => entry.hash),
    ["modified"]
  )
  assert.deepEqual(
    filterSourceFiles(entries, git, false, true)[0].locations.map((item) => item.file),
    ["new.ts"]
  )
  assert.equal(filterSourceFiles(entries, git, true, true).length, 2)
})

test("Git status reads staged and untracked files without changing the index", async (t) => {
  const f = await fixture()
  t.after(f.cleanup)
  execFileSync("git", ["init", "--quiet", f.root])
  await writeFile(resolve(f.root, "src/staged.ts"), "initial")
  execFileSync("git", ["-C", f.root, "add", "src/staged.ts"])
  await writeFile(resolve(f.root, "src/staged.ts"), "changed")
  await writeFile(resolve(f.root, "src/new.ts"), "new")
  const before = execFileSync("git", ["-C", f.root, "ls-files", "--stage"], { encoding: "utf8" })
  const status = await readGitStatus(f.root)
  assert.equal(status.available, true)
  assert.equal(status.files["src/staged.ts"].staged, "A")
  assert.equal(status.files["src/staged.ts"].worktree, "M")
  assert.equal(status.files["src/new.ts"].kind, "new")
  assert.equal(execFileSync("git", ["-C", f.root, "ls-files", "--stage"], { encoding: "utf8" }), before)
})
