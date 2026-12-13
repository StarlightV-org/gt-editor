import { ChevronRightIcon, CodeXmlIcon, FileCode2Icon, FolderIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { Entry, GitFileStatus, GitSnapshot } from "../../shared/types"

export interface Scope {
  file: string
  component?: string
}
type Tree = { children: Map<string, Tree>; files: Map<string, Map<string, Set<string>>> }
const node = (): Tree => ({ children: new Map(), files: new Map() })

function gitColor(status?: GitFileStatus) {
  if (!status) return undefined
  const pair = `${status.staged}${status.worktree}`
  if (pair.includes("U") || pair === "AA" || pair === "DD") return "conflicted"
  if (pair.includes("D")) return "deleted"
  if (status.kind === "new") return "new"
  if (pair.includes("R")) return "renamed"
  return "modified"
}

export function SourceTree({
  entries,
  git,
  scope,
  onSelect,
}: {
  entries: Entry[]
  git?: GitSnapshot
  scope?: Scope
  onSelect: (scope?: Scope) => void
}) {
  const root = node()
  for (const entry of entries) {
    for (const location of entry.locations.length ? entry.locations : [{ file: "Unlocated", component: "Module" }]) {
      const parts = location.file.split("/")
      let branch = root
      for (const part of parts.slice(0, -1)) {
        const child = branch.children.get(part) ?? node()
        branch.children.set(part, child)
        branch = child
      }
      const file = branch.files.get(location.file) ?? new Map<string, Set<string>>()
      branch.files.set(location.file, file)
      const hashes = file.get(location.component) ?? new Set<string>()
      file.set(location.component, hashes)
      hashes.add(entry.hash)
    }
  }
  const render = (tree: Tree, prefix = "") => (
    <ul className="flex min-w-0 flex-col gap-0.5">
      {[...tree.children.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, child]) => (
          <li key={`${prefix}/${name}`}>
            <details open className="tree-folder">
              <summary>
                <ChevronRightIcon />
                <FolderIcon />
                <span className="truncate">{name}</span>
              </summary>
              <div className="tree-children">{render(child, `${prefix}/${name}`)}</div>
            </details>
          </li>
        ))}
      {[...tree.files.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([file, components]) => (
          <li key={file}>
            <details open className="tree-folder">
              <summary data-git-status={git?.available ? gitColor(git.files[file]) : undefined}>
                <ChevronRightIcon />
                <FileCode2Icon />
                <button
                  type="button"
                  className={cn("min-w-0 flex-1 truncate text-left", scope?.file === file && !scope.component && "font-semibold underline")}
                  onClick={(event) => {
                    event.preventDefault()
                    onSelect({ file })
                  }}
                  title={file}
                >
                  {file.split("/").at(-1)}
                </button>
                {git?.available && git.files[file] && (
                  <span
                    role="img"
                    className="git-status"
                    title={git.files[file].description}
                    aria-label={`${git.files[file].kind === "new" ? "New" : "Changed"} file: ${git.files[file].description}`}
                  >
                    {git.files[file].code}
                  </span>
                )}
              </summary>
              <ul className="tree-children flex flex-col gap-0.5">
                {[...components.entries()]
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([component, hashes]) => (
                    <li key={component}>
                      <Button
                        variant={scope?.file === file && scope.component === component ? "secondary" : "ghost"}
                        size="sm"
                        className="w-full justify-start"
                        onClick={() => onSelect({ file, component })}
                      >
                        <CodeXmlIcon data-icon="inline-start" data-git-status={git?.available ? gitColor(git.files[file]) : undefined} />
                        <span className="truncate" data-git-status={git?.available ? gitColor(git.files[file]) : undefined}>{component}</span>
                        <span className="ml-auto text-xs text-muted-foreground">{hashes.size}</span>
                      </Button>
                    </li>
                  ))}
              </ul>
            </details>
          </li>
        ))}
    </ul>
  )
  return (
    <nav aria-label="Source and component tree" className="flex flex-col gap-3">
      <Button variant={!scope ? "secondary" : "ghost"} className="w-full justify-start" onClick={() => onSelect()}>
        <CodeXmlIcon data-icon="inline-start" />
        All messages<span className="ml-auto text-muted-foreground">{entries.length}</span>
      </Button>
      {render(root)}
    </nav>
  )
}
