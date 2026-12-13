import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser"

export interface IcuBranch {
  name: string
  selector: string
  start: number
  end: number
  text: string
}

export function icuBranches(message: string): IcuBranch[] {
  const branches: IcuBranch[] = []
  const visit = (elements: MessageFormatElement[]) => {
    for (const element of elements) {
      if (element.type === TYPE.plural || element.type === TYPE.select) {
        for (const [selector, option] of Object.entries(element.options)) {
          if (option.location) {
            const start = option.location.start.offset + 1
            const end = option.location.end.offset - 1
            branches.push({ name: element.value, selector, start, end, text: message.slice(start, end) })
          }
          visit(option.value)
        }
      } else if (element.type === TYPE.tag) visit(element.children)
    }
  }
  try {
    visit(parse(message, { captureLocation: true }))
  } catch {
    /* The full text field remains editable while syntax is incomplete. */
  }
  return branches
}

export function sampleVariables(message: string): Record<string, string> {
  const result: Record<string, string> = {}
  const visit = (elements: MessageFormatElement[]) => {
    for (const element of elements) {
      if (element.type === TYPE.literal || element.type === TYPE.pound) continue
      if (element.type === TYPE.tag) {
        visit(element.children)
        continue
      }
      result[element.value] ??=
        element.type === TYPE.plural || element.type === TYPE.number
          ? "2"
          : element.type === TYPE.date || element.type === TYPE.time
            ? "2026-01-02T12:00:00Z"
            : element.type === TYPE.select
              ? (Object.keys(element.options).find((key) => key !== "other") ?? "other")
              : "example"
      if (element.type === TYPE.plural || element.type === TYPE.select) {
        for (const option of Object.values(element.options)) visit(option.value)
      }
    }
  }
  try {
    visit(parse(message))
  } catch {
    /* Invalid drafts have no preview. */
  }
  return result
}

export function previewIcu(message: string, locale: string, values: Record<string, string>): string {
  const render = (elements: MessageFormatElement[], pound?: number): string =>
    elements
      .map((element): string => {
        if (element.type === TYPE.literal) return element.value
        if (element.type === TYPE.pound) return pound === undefined ? "#" : new Intl.NumberFormat(locale).format(pound)
        if (element.type === TYPE.tag) return render(element.children, pound)
        const value = values[element.value] ?? `{${element.value}}`
        if (element.type === TYPE.argument) return value
        if (element.type === TYPE.select) return render((element.options[value] ?? element.options.other).value, pound)
        if (element.type === TYPE.plural) {
          const count = Number(value)
          const rule = new Intl.PluralRules(locale, { type: element.pluralType }).select(count - element.offset)
          return render(
            (element.options[`=${count}`] ?? element.options[rule] ?? element.options.other).value,
            count - element.offset
          )
        }
        if (element.type === TYPE.number) return new Intl.NumberFormat(locale).format(Number(value))
        if (element.type === TYPE.date) return new Intl.DateTimeFormat(locale).format(new Date(value))
        return new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(new Date(value))
      })
      .join("")
  try {
    return render(parse(message))
  } catch {
    return "Fix message syntax to preview this translation."
  }
}
