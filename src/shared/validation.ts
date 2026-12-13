import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser"
import { isObject, type Entry, type Json } from "./types.js"

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`
  if (isObject(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
      .join(",")}}`
  }
  return JSON.stringify(value) ?? "undefined"
}

// Keep the full immutable wire metadata. Only c and d.b contain editable JSX.
function wireInventory(value: Json, result: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const child of value) wireInventory(child, result)
  } else if (isObject(value)) {
    const immutable = { ...value }
    if ("c" in value) {
      immutable.c = "__children__"
      wireInventory(value.c, result)
    }
    if (isObject(value.d) && isObject(value.d.b)) {
      immutable.d = {
        ...value.d,
        b: Object.fromEntries(
          Object.keys(value.d.b)
            .sort()
            .map((key) => [key, "__branch__"])
        ),
      }
      for (const child of Object.values(value.d.b)) wireInventory(child, result)
    }
    result.push(stable(immutable))
  } else if (typeof value !== "string") {
    result.push(stable(value))
  }
  return result.sort()
}

function icuInventory(elements: MessageFormatElement[], inventory = new Set<string>()): Set<string> {
  for (const element of elements) {
    if (element.type === TYPE.literal || element.type === TYPE.pound) continue
    let signature = `${element.type}:${element.value}`
    if (element.type === TYPE.select) {
      signature += `:${Object.keys(element.options).sort().join(",")}`
      for (const option of Object.values(element.options)) icuInventory(option.value, inventory)
    }
    if (element.type === TYPE.plural) {
      signature += `:${element.pluralType}:${element.offset}:${Object.keys(element.options)
        .filter((key) => key.startsWith("="))
        .sort()
        .join(",")}`
      for (const option of Object.values(element.options)) icuInventory(option.value, inventory)
    }
    if (element.type === TYPE.tag) icuInventory(element.children, inventory)
    inventory.add(signature)
  }
  return inventory
}

export function validateTranslation(entry: Pick<Entry, "source" | "format">, target: Json): string[] {
  const issues: string[] = []
  if (typeof entry.source === "string" && typeof target !== "string") {
    return ["This message must remain a string."]
  }
  if (Array.isArray(entry.source) && !Array.isArray(target)) {
    return ["This JSX message must remain an array."]
  }
  if (isObject(entry.source) && !isObject(target)) {
    return ["This JSX message must remain an object."]
  }
  if (entry.format === "ICU" && typeof entry.source === "string" && typeof target === "string") {
    try {
      const source = [...icuInventory(parse(entry.source))].sort()
      const translated = [...icuInventory(parse(target))].sort()
      if (stable(source) !== stable(translated)) {
        issues.push("Keep the source variables, formatting types, select choices, and exact-number plural branches.")
      }
    } catch (error) {
      issues.push(`Invalid ICU message: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  if (entry.format === "JSX" && stable(wireInventory(entry.source)) !== stable(wireInventory(target))) {
    issues.push("Keep every JSX element, variable, and branch with its original GT metadata. Text and node order may change.")
  }
  return issues
}
