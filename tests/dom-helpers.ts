import { JSDOM } from "jsdom"

export function browserDom() {
  const dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", {
    pretendToBeVisual: true,
    url: "http://127.0.0.1:12345/",
  })
  const { window } = dom
  const keys = [
    "window",
    "document",
    "navigator",
    "Node",
    "Text",
    "Element",
    "HTMLElement",
    "DocumentFragment",
    "DOMParser",
    "MutationObserver",
    "ShadowRoot",
    "Range",
    "KeyboardEvent",
    "MouseEvent",
    "DOMRect",
    "getComputedStyle",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "innerHeight",
    "innerWidth",
  ]
  const saved = new Map<string, PropertyDescriptor | undefined>()
  for (const key of keys) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
    let value = key === "window" ? window : (window as unknown as Record<string, unknown>)[key]
    if (["getComputedStyle", "requestAnimationFrame", "cancelAnimationFrame"].includes(key) && typeof value === "function")
      value = value.bind(window)
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  saved.set("IS_REACT_ACT_ENVIRONMENT", Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT"))
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", { configurable: true, writable: true, value: true })
  window.HTMLElement.prototype.setPointerCapture = () => undefined
  window.HTMLElement.prototype.releasePointerCapture = () => undefined
  window.HTMLElement.prototype.scrollIntoView = () => undefined
  window.Range.prototype.getBoundingClientRect = () => new window.DOMRect()
  window.Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  return {
    dom,
    window,
    cleanup() {
      window.close()
      for (const [key, descriptor] of saved) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor)
        else Reflect.deleteProperty(globalThis, key)
      }
    },
  }
}
