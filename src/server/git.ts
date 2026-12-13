import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { relative, resolve } from "node:path"
import { inside } from "./config.js"
import type { GitSnapshot, GitFileStatus } from "../shared/types.js"

const execute = promisify(execFile)

export function parseGitStatus(output: string, repository: string, project: string): Record<string, GitFileStatus> {
  const records = output.split("\0")
  const files: Record<string, GitFileStatus> = {}
  for (let index = 0; index < records.length; index++) {
    const record = records[index]
    if (record.length < 4) continue
    const staged = record[0]
    const worktree = record[1]
    const path = resolve(repository, record.slice(3))
    // In porcelain v1 -z, the destination of a rename comes first.
    if (staged === "R" || staged === "C" || worktree === "R" || worktree === "C") index++
    if (!inside(project, path)) continue
    const isNew = staged === "?" || staged === "A" || staged === "C"
    const code = staged === "?" ? "U" : staged !== " " ? staged : worktree
    files[relative(project, path).replaceAll("\\", "/")] = {
      kind: isNew ? "new" : "changed",
      code,
      staged,
      worktree,
      description:
        staged === "?"
          ? "Untracked file"
          : `Index: ${staged === " " ? "unchanged" : staged}; working tree: ${worktree === " " ? "unchanged" : worktree}`,
    }
  }
  return files
}

export async function readGitStatus(project: string): Promise<GitSnapshot> {
  try {
    const { stdout: root } = await execute("git", ["-C", project, "rev-parse", "--show-toplevel"], {
      timeout: 5000,
      windowsHide: true,
    })
    const repository = root.trim()
    const { stdout } = await execute(
      "git",
      [
        "--no-optional-locks",
        "-C",
        project,
        "status",
        "--porcelain=v1",
        "-z",
        "--untracked-files=all",
        "--ignored=no",
        "--",
        ".",
      ],
      { timeout: 5000, maxBuffer: 16 * 1024 * 1024, windowsHide: true }
    )
    return { available: true, files: parseGitStatus(stdout, repository, project) }
  } catch {
    return { available: false, files: {} }
  }
}
