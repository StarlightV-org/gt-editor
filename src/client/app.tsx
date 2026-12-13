import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCheckIcon,
  CodeXmlIcon,
  FolderTreeIcon,
  LanguagesIcon,
  RefreshCwIcon,
  RotateCcwIcon,
} from "lucide-react"
import { api } from "./api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import { SourceTree, type Scope } from "./components/source-tree"
import { TranslationEditor, type Draft } from "./components/translation-editor"
import { cn } from "@/lib/utils"
import { equal, plainText, type Entry, type LocaleSnapshot, type ProjectSnapshot } from "../shared/types"
import { PanelResize } from "./components/panel-resize"
import { usePanelWidths } from "./lib/use-panel-widths"
import { DEFAULT_WIDTHS, MESSAGES_MIN, SOURCE_MIN } from "../shared/layout"
import { filterSourceFiles } from "../shared/source-files"
import { EditorNotices } from "./components/editor-notices"

function stateOf(entry: Entry, catalog: LocaleSnapshot | undefined): string {
  if (!catalog || !Object.hasOwn(catalog.catalog, entry.hash)) return "Missing"
  if (catalog.reviewed.includes(entry.hash)) return "Reviewed"
  return equal(entry.source, catalog.catalog[entry.hash]) ? "Needs review" : "Translated"
}

export function App() {
  const [project, setProject] = useState<ProjectSnapshot>()
  const [locale, setLocale] = useState("")
  const [catalog, setCatalog] = useState<LocaleSnapshot>()
  const [scope, setScope] = useState<Scope>()
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState("all")
  const [selected, setSelected] = useState("")
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [treeOpen, setTreeOpen] = useState(true)
  const [changedOnly, setChangedOnly] = useState(false)
  const [newOnly, setNewOnly] = useState(false)
  const panels = usePanelWidths(treeOpen)
  const search = useRef<HTMLInputElement>(null)
  const activeMessage = useRef<HTMLButtonElement>(null)
  const saveInProgress = useRef(false)

  useEffect(() => {
    if (project?.git?.available === false) {
      setChangedOnly(false)
      setNewOnly(false)
    }
  }, [project?.git?.available])

  useEffect(() => {
    let active = true
    api
      .project()
      .then((data) => {
        if (!active) return
        setProject(data)
        setLocale(data.locales[0])
      })
      .catch((failure) => {
        if (active) {
          setError(String(failure.message))
          setLoading(false)
        }
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!locale) return
    let active = true
    setLoading(true)
    setCatalog(undefined)
    setError("")
    api
      .locale(locale)
      .then((data) => {
        if (active) setCatalog(data)
      })
      .catch((failure) => {
        if (active) setError(String(failure.message))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [locale])

  const sourceEntries = useMemo(
    () => filterSourceFiles(project?.entries ?? [], project?.git, changedOnly, newOnly),
    [project, changedOnly, newOnly]
  )
  const visible = useMemo(
    () =>
      sourceEntries.filter((entry) => {
        if (
          scope &&
          !(scope.file === "Unlocated" && !entry.locations.length) &&
          !entry.locations.some(
            (location) => location.file === scope.file && (!scope.component || location.component === scope.component)
          )
        )
          return false
        const text =
          `${plainText(entry.source)} ${catalog ? plainText(catalog.catalog[entry.hash] ?? "") : ""} ${entry.hash} ${entry.locations.map((item) => `${item.file} ${item.component}`).join(" ")}`.toLowerCase()
        if (!text.includes(query.toLowerCase())) return false
        const status = stateOf(entry, catalog)
        return (
          filter === "all" ||
          (filter === "missing" && status === "Missing") ||
          (filter === "review" && ["Missing", "Needs review"].includes(status)) ||
          (filter === "unreviewed" && status !== "Reviewed") ||
          (filter === "reviewed" && status === "Reviewed")
        )
      }),
    [sourceEntries, scope, query, filter, catalog]
  )
  const entry = visible.find((item) => item.hash === selected) ?? visible[0]
  useEffect(() => {
    activeMessage.current?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [entry?.hash])
  const key = entry ? `${locale}:${entry.hash}` : ""
  const draft = drafts[key]
  const value = draft?.value ?? (entry ? (catalog?.catalog[entry.hash] ?? entry.source) : "")
  const reviewed = draft?.reviewed ?? (entry ? (catalog?.reviewed.includes(entry.hash) ?? false) : false)
  const pending = Object.keys(drafts).length
  const counts =
    project?.entries.reduce(
      (result, item) => {
        const status = stateOf(item, catalog)
        result[status] = (result[status] ?? 0) + 1
        return result
      },
      {} as Record<string, number>
    ) ?? {}

  const updateDraft = useCallback(
    (patch: Partial<Draft>) => {
      if (!entry || !catalog) return
      setDrafts((previous) => ({
        ...previous,
        [key]: {
          value: previous[key]?.value ?? catalog.catalog[entry.hash] ?? entry.source,
          reviewed: previous[key]?.reviewed ?? catalog.reviewed.includes(entry.hash),
          revision: previous[key]?.revision ?? catalog.revision,
          ...patch,
        },
      }))
      setNotice("")
    },
    [entry, catalog, key]
  )

  const save = useCallback(async () => {
    if (!entry || !catalog || loading || saveInProgress.current) return
    saveInProgress.current = true
    setSaving(true)
    setError("")
    setNotice("")
    const revision = draft?.revision ?? catalog.revision
    try {
      const next = await api.save({
        locale,
        hash: entry.hash,
        value,
        reviewed,
        revision,
      })
      setCatalog(next)
      setDrafts((previous) =>
        Object.fromEntries(
          Object.entries(previous)
            .filter(([id]) => id !== key)
            .map(([id, item]) => [
              id,
              id.startsWith(`${locale}:`) && item.revision === revision ? { ...item, revision: next.revision } : item,
            ])
        )
      )
      setNotice(`Saved to ${project?.output.replaceAll("[locale]", locale)}`)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      saveInProgress.current = false
      setSaving(false)
    }
  }, [entry, catalog, loading, draft, locale, value, reviewed, key, project])

  const saveAll = useCallback(async () => {
    if (!pending || loading || saveInProgress.current) return
    saveInProgress.current = true
    setSaving(true)
    setError("")
    setNotice("")
    const revisions = new Map<string, { before: string; after: string }>()
    let saved = 0
    try {
      for (const [id, item] of Object.entries(drafts)) {
        const separator = id.indexOf(":")
        const targetLocale = id.slice(0, separator)
        const hash = id.slice(separator + 1)
        const previousRevision = revisions.get(targetLocale)
        // Only advance revisions belonging to this batch. Stale drafts must
        // still fail the server's conflict check rather than overwrite edits.
        const revision = previousRevision?.before === item.revision ? previousRevision.after : item.revision
        const next = await api.save({ locale: targetLocale, hash, ...item, revision })
        revisions.set(targetLocale, { before: item.revision, after: next.revision })
        if (targetLocale === locale) setCatalog(next)
        setDrafts((previous) =>
          Object.fromEntries(
            Object.entries(previous)
              .filter(
                ([draftId, draftItem]) =>
                  draftId !== id ||
                  draftItem.revision !== revision ||
                  draftItem.reviewed !== item.reviewed ||
                  !equal(draftItem.value, item.value)
              )
              .map(([draftId, draftItem]) => [
                draftId,
                draftId.startsWith(`${targetLocale}:`) && draftItem.revision === revision
                  ? { ...draftItem, revision: next.revision }
                  : draftItem,
              ])
          )
        )
        saved++
      }
      setNotice(`Saved ${saved} ${saved === 1 ? "draft" : "drafts"}.`)
    } catch (failure) {
      setError(`Saved ${saved} drafts. ${failure instanceof Error ? failure.message : String(failure)}`)
    } finally {
      saveInProgress.current = false
      setSaving(false)
    }
  }, [drafts, pending, loading, locale])

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault()
        if (!event.repeat) {
          if (event.shiftKey) void saveAll()
          else document.querySelector<HTMLButtonElement>("[data-save-translation]")?.click()
        }
      }
      if (
        (event.ctrlKey || event.metaKey) &&
        event.code === "Space" &&
        !event.shiftKey &&
        !event.altKey &&
        !event.defaultPrevented &&
        !(
          event.target instanceof Element &&
          event.target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']")
        )
      ) {
        event.preventDefault()
        if (!event.repeat && !loading && !saveInProgress.current && entry && catalog) {
          updateDraft({ reviewed: true })
          const next = visible[visible.findIndex((item) => item.hash === entry.hash) + 1]
          if (next) setSelected(next.hash)
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        search.current?.focus()
      }
    }
    const unload = (event: BeforeUnloadEvent) => {
      if (pending) {
        event.preventDefault()
        event.returnValue = ""
      }
    }
    window.addEventListener("keydown", keydown)
    window.addEventListener("beforeunload", unload)
    return () => {
      window.removeEventListener("keydown", keydown)
      window.removeEventListener("beforeunload", unload)
    }
  }, [pending, saveAll, loading, entry, catalog, updateDraft, visible])

  async function reload(rescan = false) {
    if (pending && !window.confirm("Discard unsaved edits and reload from disk?")) return
    setLoading(true)
    setError("")
    setNotice("")
    try {
      if (rescan) setProject(await api.rescan())
      setCatalog(await api.locale(locale))
      setDrafts({})
      setNotice(rescan ? "Source messages rescanned." : "Catalog reloaded from disk.")
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="editor-shell">
      <header className="app-header">
        <div className="brand-mark">
          <LanguagesIcon className="size-5" />
        </div>
        <div className="flex min-w-0 flex-col">
          <h1 className="font-semibold tracking-tight">GT Editor</h1>
          <p className="truncate text-xs text-muted-foreground">{project?.name ?? "Local translation workbench"}</p>
        </div>
        <Badge variant="outline" className="ml-3 hidden sm:inline-flex">
          <span className="size-1.5 rounded-full bg-primary" />
          Local only
        </Badge>
        <div className="ml-auto flex items-center gap-2">
          {pending > 0 && <span className="hidden text-xs text-muted-foreground sm:inline">{pending} unsaved</span>}
          <Button variant="ghost" size="sm" disabled={!project || loading || saving} onClick={() => void reload(true)}>
            <RefreshCwIcon data-icon="inline-start" />
            Rescan
          </Button>
          <Button variant="outline" size="sm" disabled={!catalog || loading || saving} onClick={() => void reload()}>
            <RotateCcwIcon data-icon="inline-start" />
            <span className="hidden sm:inline">Reload catalog</span>
          </Button>
          <NativeSelect
            aria-label="Target language"
            value={locale}
            onChange={(event) => {
              setLocale(event.target.value)
              setNotice("")
            }}
            disabled={!project || saving}
          >
            {project?.locales.map((item) => (
              <NativeSelectOption value={item} key={item}>
                {item.toUpperCase()}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </header>
      <div className="workbench-toolbar">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Toggle source tree"
          aria-expanded={treeOpen}
          onClick={() => setTreeOpen(!treeOpen)}
        >
          <FolderTreeIcon />
        </Button>
        <Input
          ref={search}
          aria-label="Search messages, translations, or components"
          placeholder="Search messages, translations, components…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="max-w-xl"
        />
        <kbd className="hidden rounded border px-1.5 py-0.5 text-xs text-muted-foreground lg:block">Ctrl K</kbd>
        <div className="ml-auto">
          <NativeSelect
            aria-label="Message status filter"
            size="sm"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <NativeSelectOption value="all">All messages</NativeSelectOption>
            <NativeSelectOption value="missing">Missing</NativeSelectOption>
            <NativeSelectOption value="review">Needs attention</NativeSelectOption>
            <NativeSelectOption value="unreviewed">Not reviewed</NativeSelectOption>
            <NativeSelectOption value="reviewed">Reviewed</NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      <EditorNotices error={error} warnings={project?.warnings} />
      <div
        ref={panels.ref}
        className={cn("workbench", !treeOpen && "without-tree")}
        style={
          {
            "--source-width": `${panels.widths.source}px`,
            "--messages-width": `${panels.widths.messages}px`,
          } as CSSProperties
        }
      >
        {treeOpen && (
          <>
            <aside className="source-panel">
              <div className="panel-heading">Source explorer</div>
              <fieldset
                className="git-filters"
                disabled={!project?.git?.available}
                title={
                  project?.git?.available
                    ? "Git status refreshes when you rescan. Select both to show changed and new files together."
                    : "This project is not a Git worktree, or Git is unavailable."
                }
              >
                <legend className="sr-only">Git file filters</legend>
                <label>
                  <input
                    type="checkbox"
                    checked={changedOnly}
                    onChange={(event) => {
                      setChangedOnly(event.target.checked)
                      setScope(undefined)
                    }}
                  />
                  Changed
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={newOnly}
                    onChange={(event) => {
                      setNewOnly(event.target.checked)
                      setScope(undefined)
                    }}
                  />
                  New
                </label>
              </fieldset>
              {project?.git?.available === false && (
                <p className="mb-3 px-2 text-xs text-muted-foreground">Git status unavailable</p>
              )}
              {project && <SourceTree entries={sourceEntries} git={project.git} scope={scope} onSelect={setScope} />}
            </aside>
            <PanelResize
              className="source-resize"
              label="Resize source explorer"
              value={panels.widths.source}
              min={SOURCE_MIN}
              max={panels.maxSource}
              onChange={(value) => panels.resize("source", value)}
              onReset={() => panels.resize("source", DEFAULT_WIDTHS.source)}
            />
          </>
        )}
        <section className="message-panel" aria-label="Messages">
          <div className="panel-heading">
            <span>{scope?.component ?? scope?.file.split("/").at(-1) ?? "All messages"}</span>
            <span>{visible.length}</span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {visible.map((item) => {
              const status = stateOf(item, catalog)
              return (
                <button
                  type="button"
                  className={cn("message-row", entry?.hash === item.hash && "selected")}
                  ref={entry?.hash === item.hash ? activeMessage : undefined}
                  key={item.hash}
                  aria-pressed={entry?.hash === item.hash}
                  onClick={() => setSelected(item.hash)}
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span className={cn("status-dot", status === "Reviewed" && "reviewed", status === "Missing" && "missing")} />
                    <span className="text-[11px] text-muted-foreground">{status}</span>
                    {drafts[`${locale}:${item.hash}`] && <span className="ml-auto text-[11px] text-primary">Draft</span>}
                  </div>
                  <p className="line-clamp-2 text-sm leading-6 wrap-break-word">{plainText(item.source) || "Empty message"}</p>
                  <p className="mt-2 truncate font-mono text-[10px] text-muted-foreground">
                    {item.locations[0]?.component ?? "Module"} · {item.hash.slice(0, 8)}
                  </p>
                </button>
              )
            })}
            {!visible.length && !loading && (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <CodeXmlIcon />
                  </EmptyMedia>
                  <EmptyTitle>No matching messages</EmptyTitle>
                  <EmptyDescription>Try a different search, source file, or status filter.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </div>
        </section>
        <PanelResize
          className="messages-resize"
          label="Resize message list"
          value={panels.widths.messages}
          min={MESSAGES_MIN}
          max={panels.maxMessages}
          onChange={(value) => panels.resize("messages", value)}
          onReset={() => panels.resize("messages", DEFAULT_WIDTHS.messages)}
        />
        <main className="detail-panel">
          {loading ? (
            <Empty>
              <Spinner />
              <EmptyTitle>Loading local catalog…</EmptyTitle>
            </Empty>
          ) : entry && catalog && project ? (
            <TranslationEditor
              key={key}
              entry={entry}
              locale={locale}
              defaultLocale={project.defaultLocale}
              value={value}
              reviewed={reviewed}
              dirty={!!draft}
              saving={saving}
              onChange={(next) => updateDraft({ value: next })}
              onReviewed={(next) => updateDraft({ reviewed: next })}
              onSave={() => void save()}
              onReset={() =>
                setDrafts((previous) => {
                  const next = { ...previous }
                  delete next[key]
                  return next
                })
              }
            />
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <LanguagesIcon />
                </EmptyMedia>
                <EmptyTitle>{project?.entries.length ? "Select a message" : "No messages found"}</EmptyTitle>
                <EmptyDescription>
                  {error
                    ? "Resolve the error above, then reload."
                    : "Mark source content with GT and rescan to start translating."}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </main>
      </div>
      <footer className="app-footer">
        <span className="flex items-center gap-2">
          <CheckCheckIcon className="size-3.5" />
          {counts.Reviewed ?? 0} reviewed
          <span className="hidden sm:inline">
            · {counts.Translated ?? 0} translated · {(counts.Missing ?? 0) + (counts["Needs review"] ?? 0)} need attention
          </span>
        </span>
        <span role="status" aria-live="polite" className="ml-auto min-w-0 truncate">
          {notice || (project ? `GT ${project.extractorVersion} · Ctrl S to save` : "No cloud connection")}
        </span>
        <div className="ml-2 flex gap-1">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Previous message"
            disabled={!entry || visible.indexOf(entry) <= 0}
            onClick={() => entry && setSelected(visible[visible.indexOf(entry) - 1].hash)}
          >
            <ArrowLeftIcon />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label="Next message"
            disabled={!entry || visible.indexOf(entry) >= visible.length - 1}
            onClick={() => entry && setSelected(visible[visible.indexOf(entry) + 1].hash)}
          >
            <ArrowRightIcon />
          </Button>
        </div>
      </footer>
    </div>
  )
}
