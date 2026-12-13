import { useEffect, useId, useRef, useState } from "react"
import { Node, type Editor } from "@tiptap/core"
import { EditorContent, useEditor } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import { BracesIcon, PlusIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { createRichMessage, completionItems, type Insertion } from "../lib/rich-message"
import type { Entry, Json } from "../../shared/types"

interface Completion {
  from: number
  to: number
  query: string
  selected: number
  left: number
  top: number
}

export function RichMessageEditor({
  entry,
  value,
  onChange,
  onError,
  label,
}: {
  entry: Entry
  value: Json
  onChange: (value: Json) => void
  onError: (message: string) => void
  label: string
}) {
  const id = useId()
  const wrapper = useRef<HTMLDivElement>(null)
  const current = createRichMessage(entry, value)
  const codec = useRef(current)
  // Keep previous token variants available to undo/redo and incomplete ICU drafts.
  for (const [key, token] of codec.current.tokens) if (!current.tokens.has(key)) current.tokens.set(key, token)
  codec.current = current
  const callbacks = useRef({ onChange, onError })
  callbacks.current = { onChange, onError }
  const editorRef = useRef<Editor | null>(null)
  const lastSent = useRef(JSON.stringify(value))
  const [completion, setCompletion] = useState<Completion>()
  const completionRef = useRef<Completion | undefined>(undefined)
  const chooseRef = useRef<(item: Insertion) => void>(() => undefined)
  const menu = (next: Completion | undefined) => {
    completionRef.current = next
    setCompletion(next)
  }

  const editor = useEditor(
    {
      immediatelyRender: false,
      extensions: [
        StarterKit.configure({
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          code: false,
          codeBlock: false,
          blockquote: false,
          bulletList: false,
          orderedList: false,
          listItem: false,
          listKeymap: false,
          horizontalRule: false,
          heading: false,
          link: false,
          trailingNode: false,
        }),
        Node.create({
          name: "gtToken",
          group: "inline",
          inline: true,
          atom: true,
          selectable: true,
          addAttributes: () => ({ id: { default: "" } }),
          parseHTML: () => [
            { tag: "span[data-gt-token]", getAttrs: (element) => ({ id: element.getAttribute("data-gt-token") }) },
          ],
          renderHTML: ({ node }) => {
            const token = codec.current.tokens.get(String(node.attrs.id))
            return [
              "span",
              {
                "data-gt-token": node.attrs.id,
                "data-kind": token?.kind ?? "variable",
                class: "gt-inline-token",
                contenteditable: "false",
                title: token?.kind === "icu" ? token.raw : "GT identity is preserved. Select or move this chip as a unit.",
              },
              token?.label ?? "Unknown variable",
            ]
          },
        }),
      ],
      content: current.doc,
      editorProps: {
        attributes: {
          role: "textbox",
          "aria-label": label,
          "aria-multiline": "true",
          "aria-autocomplete": "list",
          "aria-controls": `${id}-completions`,
          class: "rich-message-input",
          spellcheck: "true",
        },
        handleKeyDown: (view, event) => {
          if (view.composing || event.isComposing) return false
          if (event.ctrlKey && (event.code === "Space" || event.key === " ")) {
            event.preventDefault()
            const { from, to } = view.state.selection
            const before = view.state.doc.textBetween(Math.max(0, from - 80), from, "\n", "\ufffc")
            const prefix = before.match(/\{?[\w.-]+$/)?.[0] ?? ""
            const bounds = wrapper.current?.getBoundingClientRect()
            let left = 0,
              top = 36
            try {
              const caret = view.coordsAtPos(from)
              left = Math.max(0, Math.min(caret.left - (bounds?.left ?? 0), (bounds?.width ?? 340) - 320))
              top = caret.bottom - (bounds?.top ?? 0) + 6
            } catch {
              /* Headless DOMs and hidden tabs have no caret geometry. */
            }
            menu({ from: from - prefix.length, to, query: prefix, selected: 0, left, top })
            return true
          }
          const active = completionRef.current
          if (!active) return false
          const items = completionItems(codec.current.palette, active.query)
          if (event.key === "Escape") {
            menu(undefined)
            return true
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            menu({
              ...active,
              selected: items.length ? (active.selected + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length : 0,
            })
            return true
          }
          if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault()
            const item = items[Math.min(active.selected, items.length - 1)]
            if (item) chooseRef.current(item)
            else menu(undefined)
            return true
          }
          return false
        },
      },
      onUpdate: ({ editor: active }) => {
        const popup = completionRef.current
        if (popup) {
          const to = active.state.selection.from
          const query = to >= popup.from ? active.state.doc.textBetween(popup.from, to, "", "\ufffc") : ""
          if (to < popup.from || /[\s\ufffc]/.test(query)) menu(undefined)
          else menu({ ...popup, to, query, selected: 0 })
        }
        try {
          const next = codec.current.decode(active.getJSON())
          lastSent.current = JSON.stringify(next)
          callbacks.current.onError("")
          callbacks.current.onChange(next)
        } catch (error) {
          callbacks.current.onError(error instanceof Error ? error.message : String(error))
        }
      },
      onBlur: () => menu(undefined),
    },
    []
  )
  editorRef.current = editor

  chooseRef.current = (item) => {
    const active = editorRef.current
    if (!active) return
    const popup = completionRef.current
    menu(undefined)
    if (item.unique) {
      let existing: number | undefined
      active.state.doc.descendants((node, position) => {
        if (existing === undefined && node.type.name === "gtToken" && node.attrs.id === item.id) existing = position
      })
      if (existing !== undefined) {
        active.chain().focus().setNodeSelection(existing).run()
        return
      }
    }
    const selection = popup ? { from: popup.from, to: popup.to } : active.state.selection
    active.chain().focus().insertContentAt({ from: selection.from, to: selection.to }, structuredClone(item.content)).run()
  }

  useEffect(() => {
    if (!editor || JSON.stringify(value) === lastSent.current) return
    lastSent.current = JSON.stringify(value)
    editor.commands.setContent(codec.current.doc, { emitUpdate: false })
    callbacks.current.onError("")
    completionRef.current = undefined
    setCompletion(undefined)
  }, [editor, value])

  const suggestions = completion ? completionItems(current.palette, completion.query) : []
  useEffect(() => {
    const dom = editor?.view.dom
    if (!dom) return
    if (completion && suggestions.length)
      dom.setAttribute("aria-activedescendant", `${id}-option-${Math.min(completion.selected, suggestions.length - 1)}`)
    else dom.removeAttribute("aria-activedescendant")
    dom.setAttribute("aria-expanded", String(!!completion))
  }, [editor, completion, suggestions.length, id])

  return (
    <Field>
      <FieldLabel className="sr-only">{label}</FieldLabel>
      <div className="rich-message-wrapper" ref={wrapper}>
        <EditorContent editor={editor} />
        {completion && (
          <div
            className="variable-completions"
            id={`${id}-completions`}
            role="listbox"
            aria-label="Variable suggestions"
            style={{ left: completion.left, top: completion.top }}
            onMouseDown={(event) => event.preventDefault()}
          >
            <div className="completion-heading">
              Variables and elements <kbd>Enter ↵</kbd>
            </div>
            {suggestions.map((item, index) => (
              <button
                type="button"
                role="option"
                aria-selected={index === Math.min(completion.selected, suggestions.length - 1)}
                id={`${id}-option-${index}`}
                key={item.id}
                onMouseEnter={() => menu({ ...completion, selected: index })}
                onClick={() => chooseRef.current(item)}
              >
                <BracesIcon className="size-3.5" />
                <span>{item.label}</span>
                <small>{item.kind}</small>
              </button>
            ))}
            {!suggestions.length && <p className="p-3 text-xs text-muted-foreground">No matching variables.</p>}
          </div>
        )}
      </div>
      {current.palette.length > 0 && (
        <fieldset className="variable-palette" aria-label="Available variables and elements">
          {current.palette.map((item) => (
            <Button
              key={item.id}
              variant="outline"
              size="xs"
              title={`Insert or select ${item.label}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => chooseRef.current(item)}
            >
              <PlusIcon data-icon="inline-start" />
              <code>{item.label}</code>
              <span className="text-muted-foreground">{item.kind}</span>
            </Button>
          ))}
        </fieldset>
      )}
      <FieldDescription>
        Type to translate. Click a variable to insert it, or use <kbd>Ctrl Space</kbd>, <kbd>↑</kbd>/<kbd>↓</kbd>, and{" "}
        <kbd>Enter</kbd>. Variables move and delete as a unit.
      </FieldDescription>
    </Field>
  )
}
