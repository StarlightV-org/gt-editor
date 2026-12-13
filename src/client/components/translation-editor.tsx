import { useState } from "react"
import { BracesIcon, CheckIcon, CopyIcon, FileCode2Icon, RotateCcwIcon, SaveIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Field, FieldLabel, FieldDescription, FieldGroup } from "@/components/ui/field"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Spinner } from "@/components/ui/spinner"
import { MessagePreview } from "./message-tree"
import { icuBranches, previewIcu, sampleVariables } from "../../shared/icu"
import { equal, type Entry, type Json } from "../../shared/types"
import { validateTranslation } from "../../shared/validation"
import { RichMessageEditor } from "./rich-message-editor"

export interface Draft {
  value: Json
  reviewed: boolean
  revision: string
}

export function TranslationEditor({
  entry,
  locale,
  defaultLocale,
  value,
  reviewed,
  dirty,
  saving,
  onChange,
  onReviewed,
  onSave,
  onReset,
}: {
  entry: Entry
  locale: string
  defaultLocale: string
  value: Json
  reviewed: boolean
  dirty: boolean
  saving: boolean
  onChange: (value: Json) => void
  onReviewed: (value: boolean) => void
  onSave: () => void
  onReset: () => void
}) {
  const [raw, setRaw] = useState<string>()
  const [rawError, setRawError] = useState("")
  const [wireError, setWireError] = useState("")
  const [resetKey, setResetKey] = useState(0)
  const [samples, setSamples] = useState<Record<string, string>>({})
  const issues = validateTranslation(entry, value)
  const branches = entry.format === "ICU" && typeof value === "string" ? icuBranches(value) : []
  const variables = entry.format === "ICU" && typeof value === "string" ? sampleVariables(value) : {}
  const previewValues = { ...variables, ...samples }
  const location = entry.locations[0]
  return (
    <article className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Translation editor" aria-busy={saving} inert={saving}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
        <div className="flex min-w-0 items-center gap-2">
          <Badge variant="outline">{entry.format === "JSX" ? "<T>" : entry.format}</Badge>
          <code className="truncate text-xs text-muted-foreground" title={entry.hash}>
            {entry.hash}
          </code>
          {dirty && <Badge variant="secondary">Unsaved</Badge>}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={saving || (!dirty && !wireError)}
            onClick={() => {
              setRaw(undefined)
              setRawError("")
              setWireError("")
              setResetKey((key) => key + 1)
              onReset()
            }}
          >
            <RotateCcwIcon data-icon="inline-start" />
            Revert
          </Button>
          <Button
            data-save-translation
            size="sm"
            disabled={saving || (!dirty && reviewed) || issues.length > 0 || !!rawError || !!wireError}
            onClick={onSave}
          >
            {saving ? <Spinner data-icon="inline-start" /> : <SaveIcon data-icon="inline-start" />}
            Save translation
          </Button>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-7">
          <section aria-label="Source message" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="section-label">
                Source <span className="locale-code">{defaultLocale}</span>
              </h2>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setRaw(undefined)
                  setRawError("")
                  setWireError("")
                  setResetKey((key) => key + 1)
                  onChange(structuredClone(entry.source))
                }}
                disabled={saving}
              >
                <CopyIcon data-icon="inline-start" />
                Copy source
              </Button>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <MessagePreview value={entry.source} />
            </div>
          </section>

          <Tabs defaultValue="editor" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="section-label">
                Translation <span className="locale-code">{locale}</span>
              </h2>
              <TabsList variant="line">
                <TabsTrigger value="editor">Edit</TabsTrigger>
                <TabsTrigger value="preview">Preview</TabsTrigger>
                <TabsTrigger value="json">GT JSON</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="editor" keepMounted className="flex flex-col gap-4">
              <RichMessageEditor
                key={resetKey}
                entry={entry}
                value={value}
                onChange={(next) => {
                  setRaw(undefined)
                  setRawError("")
                  onChange(next)
                }}
                onError={(message) => {
                  setWireError(message)
                  if (message) onChange(value)
                }}
                label={`${locale} translation`}
              />
              {branches.length > 0 && (
                <details className="rounded-lg border p-4">
                  <summary className="cursor-pointer text-sm font-medium">
                    Plural and select branches <span className="text-muted-foreground">· {branches.length}</span>
                  </summary>
                  <FieldGroup className="mt-4">
                    {branches.map((branch, index) => (
                      <Field key={`${branch.name}-${branch.selector}-${branch.start}`}>
                        <FieldLabel htmlFor={`branch-${index}`}>
                          <code>{branch.name}</code>
                          <Badge variant="outline">{branch.selector}</Badge>
                        </FieldLabel>
                        <Textarea
                          id={`branch-${index}`}
                          value={branch.text}
                          onChange={(event) => {
                            if (typeof value === "string") {
                              setRaw(undefined)
                              setRawError("")
                              onChange(value.slice(0, branch.start) + event.target.value + value.slice(branch.end))
                            }
                          }}
                        />
                      </Field>
                    ))}
                  </FieldGroup>
                </details>
              )}
              {entry.format === "ICU" && (
                <p className="text-xs leading-5 text-muted-foreground">
                  ICU syntax is validated before saving. Keep variables like {"{name}"} intact. Plurals must include an{" "}
                  <code>other</code> branch.
                </p>
              )}
              {entry.format === "JSX" && (
                <p className="text-xs leading-5 text-muted-foreground">
                  Variables are inline chips. Paired element markers preserve nested GT markup without splitting your translation
                  into separate boxes.
                </p>
              )}
            </TabsContent>
            <TabsContent value="preview" className="flex flex-col gap-4">
              <div className="rounded-xl border bg-card p-6 text-lg leading-8 wrap-break-word whitespace-pre-wrap">
                {entry.format === "ICU" && typeof value === "string" ? (
                  previewIcu(value, locale, previewValues)
                ) : (
                  <MessagePreview value={value} />
                )}
              </div>
              {!!Object.keys(variables).length && (
                <FieldGroup className="grid gap-3 sm:grid-cols-2">
                  {Object.keys(variables).map((name) => (
                    <Field key={name}>
                      <FieldLabel htmlFor={`sample-${name}`}>{name}</FieldLabel>
                      <Input
                        id={`sample-${name}`}
                        value={previewValues[name]}
                        onChange={(event) => setSamples({ ...samples, [name]: event.target.value })}
                      />
                    </Field>
                  ))}
                </FieldGroup>
              )}
              <p className="text-xs leading-5 text-muted-foreground">
                A safe text/markup preview, not a running application component. ICU number/date styles are simplified. Project
                code and event handlers are never executed.
              </p>
            </TabsContent>
            <TabsContent value="json" className="flex flex-col gap-3">
              <Field>
                <FieldLabel htmlFor="raw-json">
                  <BracesIcon className="size-4" />
                  GT wire format
                </FieldLabel>
                <Textarea
                  id="raw-json"
                  className="min-h-64 font-mono"
                  spellCheck={false}
                  aria-invalid={!!rawError}
                  value={raw ?? JSON.stringify(value, null, 2)}
                  onChange={(event) => {
                    setRaw(event.target.value)
                    try {
                      const next = JSON.parse(event.target.value) as Json
                      setRawError("")
                      onChange(next)
                    } catch {
                      setRawError("Complete the JSON before saving.")
                    }
                  }}
                />
                <FieldDescription>Advanced editing. Metadata and placeholder validation still applies.</FieldDescription>
              </Field>
            </TabsContent>
          </Tabs>
          {(issues.length > 0 || rawError || wireError) && (
            <Alert variant="destructive">
              <AlertTitle>Cannot save this translation yet</AlertTitle>
              <AlertDescription>
                <ul className="list-inside list-disc">
                  {[...issues, ...(rawError ? [rawError] : []), ...(wireError ? [wireError] : [])].map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
          <Field orientation="horizontal">
            <input
              id="reviewed"
              type="checkbox"
              checked={reviewed}
              onChange={(event) => onReviewed(event.target.checked)}
              className="size-4 accent-primary"
            />
            <FieldLabel htmlFor="reviewed">
              <CheckIcon className="size-4" />
              Mark as reviewed
            </FieldLabel>
          </Field>
          {equal(entry.source, value) && !reviewed && (
            <p className="text-xs text-muted-foreground">
              This translation matches the source. Mark it as reviewed if that is intentional.
            </p>
          )}

          <section className="flex flex-col gap-3 border-t pt-5" aria-label="Source context">
            <h2 className="section-label">
              <FileCode2Icon className="size-4" />
              Source context
            </h2>
            {entry.locations.map((item, index) => (
              <details key={JSON.stringify(item)} open={index === 0} className="overflow-hidden rounded-lg border">
                <summary className="cursor-pointer bg-muted/40 px-4 py-3 text-xs">
                  <code>
                    {item.file}
                    {item.line ? `:${item.line}` : ""}
                  </code>
                  <span className="ml-2 text-muted-foreground">{item.component}</span>
                </summary>
                <pre className="overflow-x-auto p-4 text-xs leading-6">
                  <span className="text-muted-foreground">{item.before ? `${item.before}\n` : ""}</span>
                  <mark className="bg-primary/10 text-foreground">{item.target ?? "Source location unavailable."}</mark>
                  <span className="text-muted-foreground">{item.after ? `\n${item.after}` : ""}</span>
                </pre>
              </details>
            ))}
            {!location && (
              <p className="text-xs text-muted-foreground">No source location metadata is available for this entry.</p>
            )}
          </section>
        </div>
      </div>
    </article>
  )
}
