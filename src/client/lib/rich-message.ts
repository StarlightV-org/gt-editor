import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser"
import type { JSONContent } from "@tiptap/core"
import { isObject, type Entry, type Json } from "../../shared/types"

interface TokenIdentity {
  id: string
  label: string
  key: string
}

export type RichToken = TokenIdentity &
  (
    | { kind: "variable" | "opaque"; template: Json }
    | { kind: "open"; template: Record<string, Json> }
    | { kind: "close" }
    | { kind: "branch-open" | "branch-close"; branch: string }
    | { kind: "icu"; raw: string }
  )

export interface Insertion {
  id: string
  label: string
  kind: string
  unique: boolean
  content: JSONContent[]
}

function stable(value: Json): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`
  if (isObject(value))
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
      .join(",")}}`
  return JSON.stringify(value)
}

function text(value: string): JSONContent[] {
  return value
    .split("\n")
    .flatMap((part, index) => [...(index ? [{ type: "hardBreak" }] : []), ...(part ? [{ type: "text", text: part }] : [])])
}

function compact(values: Json[], original: Json): Json {
  if (Array.isArray(original)) return values
  if (typeof original === "string" && values.every((value) => typeof value === "string")) return values.join("")
  if (values.length === 1) return values[0]
  return values.length ? values : ""
}

export function createRichMessage(entry: Pick<Entry, "source" | "format">, value: Json) {
  const tokens = new Map<string, RichToken>()
  const palette = new Map<string, Insertion>()
  const atom = (token: RichToken) => {
    tokens.set(token.id, token)
    return { type: "gtToken", attrs: { id: token.id } }
  }

  const encodeJsx = (node: Json, source = false): JSONContent[] => {
    if (typeof node === "string") return text(node)
    if (Array.isArray(node)) return node.flatMap((child) => encodeJsx(child, source))
    if (!isObject(node))
      return [atom({ id: `opaque:${stable(node)}`, key: stable(node), label: String(node), kind: "opaque", template: node })]
    const immutable = { ...node }
    if ("c" in node) immutable.c = "__children__"
    const branches = isObject(node.d) && isObject(node.d.b) ? node.d.b : undefined
    if (branches)
      immutable.d = {
        ...(node.d as Record<string, Json>),
        b: Object.fromEntries(
          Object.keys(branches)
            .sort()
            .map((key) => [key, "__branch__"])
        ),
      }
    const key = stable(immutable)
    if ("k" in node || (!("c" in node) && !branches)) {
      const id = `node:${key}`
      const token = atom({
        id,
        key,
        label: String(node.k ?? node.t ?? "GT node"),
        kind: "k" in node ? "variable" : "opaque",
        template: node,
      })
      if (source)
        palette.set(id, {
          id,
          label: String(node.k ?? node.t ?? "GT node"),
          kind: "k" in node ? "variable" : "element",
          unique: true,
          content: [token],
        })
      return [token]
    }
    const label = String(node.t ?? "branch")
    const id = `open:${key}`
    const open = atom({ id, key, label: `<${label}>`, kind: "open", template: node })
    const close = atom({ id: `close:${key}`, key, label: `</${label}>`, kind: "close" })
    const children = "c" in node ? encodeJsx(node.c, source) : []
    for (const [branch, child] of Object.entries(branches ?? {})) {
      const branchKey = `${key}:${branch}`
      children.push(
        atom({ id: `branch-open:${branchKey}`, key: branchKey, label: `${branch} {`, kind: "branch-open", branch }),
        ...encodeJsx(child, source),
        atom({ id: `branch-close:${branchKey}`, key: branchKey, label: "}", kind: "branch-close", branch })
      )
    }
    const content = [open, ...children, close]
    if (source) palette.set(id, { id, label, kind: "element", unique: true, content })
    return content
  }

  const encodeIcu = (message: string, source = false): JSONContent[] => {
    try {
      const ast = parse(message, { captureLocation: true })
      const rawText = (element: MessageFormatElement) => {
        if (!element.location) throw new Error("Missing ICU source location.")
        return message.slice(element.location.start.offset, element.location.end.offset)
      }
      const register = (element: MessageFormatElement): JSONContent => {
        const raw = rawText(element)
        const name = "value" in element ? element.value : "#"
        const kind =
          element.type === TYPE.plural
            ? "plural"
            : element.type === TYPE.select
              ? "select"
              : element.type === TYPE.tag
                ? "markup"
                : element.type === TYPE.number
                  ? "number"
                  : element.type === TYPE.date
                    ? "date"
                    : element.type === TYPE.time
                      ? "time"
                      : "variable"
        const id = `icu:${raw}`
        const token = atom({ id, key: id, kind: "icu", label: kind === "variable" ? name : `${name} · ${kind}`, raw })
        if (source) {
          palette.set(id, { id, label: name, kind, unique: false, content: [token] })
          if (element.type === TYPE.plural || element.type === TYPE.select) {
            for (const option of Object.values(element.options)) {
              option.value.filter((child) => child.type !== TYPE.literal && child.type !== TYPE.pound).forEach(register)
            }
          } else if (element.type === TYPE.tag) {
            element.children.filter((child) => child.type !== TYPE.literal && child.type !== TYPE.pound).forEach(register)
          }
        }
        return token
      }
      return ast.flatMap((element) => (element.type === TYPE.literal ? text(rawText(element)) : [register(element)]))
    } catch {
      return text(message)
    }
  }
  const encode = (message: Json, source = false) =>
    entry.format === "ICU" && typeof message === "string"
      ? encodeIcu(message, source)
      : entry.format === "JSX"
        ? encodeJsx(message, source)
        : text(String(message))
  encode(entry.source, true)
  const doc: JSONContent = { type: "doc", content: [{ type: "paragraph", content: encode(value) }] }

  function decode(document: JSONContent): Json {
    type Frame = { key: string; values: Json[]; branches: Record<string, Json[]> } & (
      { kind: "root" } | { kind: "element"; template: Record<string, Json> } | { kind: "branch"; branch: string }
    )
    const stack: Frame[] = [{ kind: "root", key: "", values: [], branches: {} }]
    const currentFrame = () => {
      const frame = stack.at(-1)
      if (!frame) throw new Error("Restore the missing opening element or branch marker.")
      return frame
    }
    const append = (value: Json) => {
      const values = currentFrame().values
      if (typeof value === "string" && typeof values.at(-1) === "string")
        values[values.length - 1] = String(values.at(-1)) + value
      else values.push(value)
    }
    const visit = (node: JSONContent) => {
      if (node.type === "text") {
        append(node.text ?? "")
        return
      }
      if (node.type === "hardBreak") {
        append("\n")
        return
      }
      if (node.type !== "gtToken") {
        ;(node.content ?? []).forEach(visit)
        return
      }
      const token = tokens.get(String(node.attrs?.id))
      if (!token) throw new Error("Unknown variable or element. Insert it from the list below.")
      if (token.kind === "icu") {
        append(token.raw)
        return
      }
      if (token.kind === "variable" || token.kind === "opaque") {
        append(structuredClone(token.template))
        return
      }
      if (token.kind === "open") {
        stack.push({ kind: "element", key: token.key, template: token.template, values: [], branches: {} })
      } else if (token.kind === "branch-open") {
        if (stack.at(-1)?.kind !== "element") throw new Error("Branch markers must stay inside their element.")
        stack.push({ kind: "branch", key: token.key, branch: token.branch, values: [], branches: {} })
      } else if (token.kind === "branch-close") {
        const frame = currentFrame()
        if (frame.kind !== "branch" || frame.key !== token.key) throw new Error("Keep branch markers paired.")
        stack.pop()
        const parent = currentFrame()
        if (Object.hasOwn(parent.branches, frame.branch)) throw new Error("A branch cannot occur twice.")
        parent.branches[frame.branch] = frame.values
      } else if (token.kind === "close") {
        const frame = currentFrame()
        if (frame.kind !== "element" || frame.key !== token.key)
          throw new Error("Keep opening and closing element markers paired.")
        stack.pop()
        const result = structuredClone(frame.template)
        if ("c" in result) result.c = compact(frame.values, result.c)
        else if (frame.values.length) throw new Error("Place text inside the corresponding branch.")
        if (isObject(result.d) && isObject(result.d.b)) {
          const branches: Record<string, Json> = {}
          for (const [name, original] of Object.entries(result.d.b)) {
            if (!Object.hasOwn(frame.branches, name)) throw new Error(`Restore the ${name} branch before saving.`)
            branches[name] = compact(frame.branches[name], original)
          }
          result.d = { ...result.d, b: branches }
        } else if (Object.keys(frame.branches).length) throw new Error("This element has no branches.")
        append(result)
      }
    }
    ;(document.content ?? []).forEach((paragraph, index) => {
      if (index) append("\n")
      visit(paragraph)
    })
    if (stack.length !== 1) throw new Error("Restore the missing closing element or branch marker.")
    if (typeof entry.source === "string") {
      if (!stack[0].values.every((part) => typeof part === "string"))
        throw new Error("This message only supports text and ICU variables.")
      return stack[0].values.join("")
    }
    return compact(stack[0].values, entry.source)
  }
  return { doc, tokens, palette: [...palette.values()], decode }
}

export function completionItems(items: Insertion[], query: string): Insertion[] {
  const normalized = query.replace(/^\{/, "").toLowerCase()
  return items.filter((item) => `${item.label} ${item.kind}`.toLowerCase().includes(normalized))
}
