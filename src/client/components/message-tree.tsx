import { useId, type ReactNode } from "react"
import { ArrowDownIcon, ArrowUpIcon, BracesIcon, LockKeyholeIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field"
import { isObject, plainText, type Json } from "../../shared/types"

export function MessageTree({
  value,
  onChange,
  label = "Translation",
}: {
  value: Json
  onChange?: (value: Json) => void
  label?: string
}) {
  const id = useId()
  if (typeof value === "string") {
    if (!onChange)
      return (
        <p className="leading-7 break-words whitespace-pre-wrap">
          {value || <span className="text-muted-foreground">Empty text</span>}
        </p>
      )
    return (
      <Field>
        <FieldLabel htmlFor={id} className="sr-only">
          {label}
        </FieldLabel>
        <Textarea
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          rows={Math.min(10, Math.max(2, value.split("\n").length))}
          spellCheck
          className="min-h-20"
        />
      </Field>
    )
  }
  if (Array.isArray(value)) {
    const update = (index: number, next: Json) => onChange?.(value.map((child, at) => (at === index ? next : child)))
    const move = (from: number, to: number) => {
      const next = [...value]
      ;[next[from], next[to]] = [next[to], next[from]]
      onChange?.(next)
    }
    return (
      <FieldGroup className="gap-3">
        {value.map((child, index) => (
          <div
            className="flex min-w-0 items-start gap-2"
            key={isObject(child) && child.i !== undefined ? `node-${child.i}` : `text-${index}`}
          >
            <div className="min-w-0 flex-1">
              <MessageTree
                value={child}
                onChange={onChange ? (next) => update(index, next) : undefined}
                label={`${label}, part ${index + 1}`}
              />
            </div>
            {onChange && value.length > 1 && (
              <div className="flex shrink-0 flex-col gap-1">
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Move part ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Move part ${index + 1} down`}
                  disabled={index === value.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <ArrowDownIcon />
                </Button>
              </div>
            )}
          </div>
        ))}
      </FieldGroup>
    )
  }
  if (isObject(value)) {
    if ("k" in value) {
      return (
        <Badge variant="outline" className="w-fit">
          <LockKeyholeIcon data-icon="inline-start" />
          {String(value.k)}
          <span className="text-muted-foreground">variable</span>
        </Badge>
      )
    }
    return (
      <div className="min-w-0 rounded-lg border border-border">
        <div className="flex items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
          <BracesIcon className="size-3.5" />
          <code>{String(value.t ?? "element")}</code>
          <span className="ml-auto">node {String(value.i ?? "·")}</span>
        </div>
        {"c" in value && (
          <div className="p-3">
            <MessageTree
              value={value.c}
              onChange={onChange ? (next) => onChange({ ...value, c: next }) : undefined}
              label={label}
            />
          </div>
        )}
        {isObject(value.d) &&
          isObject(value.d.b) &&
          Object.entries(value.d.b).map(([key, child]) => (
            <div className="border-t p-3" key={key}>
              <p className="mb-2 font-mono text-xs text-muted-foreground">{key}</p>
              <MessageTree
                value={child}
                onChange={
                  onChange
                    ? (next) => {
                        const d = value.d as Record<string, Json>
                        onChange({ ...value, d: { ...d, b: { ...(d.b as Record<string, Json>), [key]: next } } })
                      }
                    : undefined
                }
                label={`${label}, ${key}`}
              />
            </div>
          ))}
        {!("c" in value) && !(isObject(value.d) && isObject(value.d.b)) && (
          <p className="p-3 text-xs text-muted-foreground">Protected GT node</p>
        )}
      </div>
    )
  }
  return <span className="font-mono text-xs text-muted-foreground">{String(value)}</span>
}

// Show only an allowlist of formatting elements. Never mount project components
// or spread source props into the DOM.
export function MessagePreview({ value }: { value: Json }): ReactNode {
  if (typeof value === "string") return value
  if (Array.isArray(value)) {
    const occurrences = new Map<string, number>()
    return value.map((child) => {
      const identity = isObject(child) && child.i !== undefined ? `node:${child.i}` : JSON.stringify(child)
      const occurrence = occurrences.get(identity) ?? 0
      occurrences.set(identity, occurrence + 1)
      return <MessagePreview key={`${identity}:${occurrence}`} value={child} />
    })
  }
  if (!isObject(value)) return null
  if ("k" in value) return <span className="preview-variable">{`{${value.k}}`}</span>
  const child = "c" in value ? <MessagePreview value={value.c} /> : null
  switch (value.t) {
    case "strong":
    case "b":
      return <strong>{child}</strong>
    case "em":
    case "i":
      return <em>{child}</em>
    case "code":
      return <code>{child}</code>
    case "br":
      return <br />
    case "p":
      return <p>{child}</p>
    default:
      return child ?? <span className="text-muted-foreground">{plainText(value)}</span>
  }
}
