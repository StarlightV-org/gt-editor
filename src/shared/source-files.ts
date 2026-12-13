import type { Entry, GitSnapshot } from "./types.js"

export function filterSourceFiles(entries: Entry[], git: GitSnapshot | undefined, changed: boolean, added: boolean): Entry[] {
  if (!changed && !added) return entries
  return entries
    .map((entry) => ({
      ...entry,
      locations: entry.locations.filter((location) => {
        const status = git?.files[location.file]
        return (changed && status?.kind === "changed") || (added && status?.kind === "new")
      }),
    }))
    .filter((entry) => entry.locations.length > 0)
}
