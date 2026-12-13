#!/usr/bin/env node
import "@starlightv-org/print"
import { randomBytes } from "node:crypto"
import { fileURLToPath } from "node:url"
import { resolve } from "node:path"
import { parseArgs } from "node:util"
import { loadConfig } from "./config.js"
import { ProjectStore } from "./store.js"
import { createEditorServer } from "./http.js"
import { openBrowser } from "./browser.js"

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: "string", short: "c", default: "gt.config.json" },
      port: { type: "string", short: "p", default: "0" },
      dev: { type: "boolean", default: false },
      "no-open": { type: "boolean", default: false },
      "check-reviewed": { type: "boolean", default: false },
      verbose: { type: "boolean", short: "v", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  })
  if (values.help) {
    process.stdout.write(
      "gt-editor [project-directory] [--config gt.config.json] [--port 0] [--no-open] [--check-reviewed] [--verbose]\n\nLocal GT catalog editor. Opens your browser by default. Node.js 22+. No cloud credentials required.\n\n--check-reviewed  Check all target translations without starting the editor. Exit 0 if all are reviewed, 1 otherwise.\n--verbose, -v     Log debug information for saves, catalog loads, rescans, and errors.\n"
    )
    return
  }
  if (positionals.length > 1) throw new Error("Pass only one project directory.")
  const port = Number(values.port)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Port must be an integer from 0 to 65535.")
  const config = await loadConfig(positionals[0] ?? ".", values.config)
  process.chdir(config.root)
  const store = new ProjectStore(config)
  const debug = values.verbose ? (message: string) => Print.Debug(message) : undefined
  const project = await store.project()
  debug?.(`Loaded project ${config.name}: ${project.entries.length} messages`)
  if (values["check-reviewed"]) {
    let unreviewed = 0
    for (const locale of config.locales) {
      const snapshot = await store.locale(locale)
      const count = project.entries.length - snapshot.reviewed.length
      debug?.(`Checked ${locale}: ${snapshot.reviewed.length}/${project.entries.length} translations reviewed`)
      if (count) {
        Print.Error(`${locale}: ${count} unreviewed translations`)
        unreviewed += count
      }
    }
    if (unreviewed) process.exitCode = 1
    else Print.Info("All translations are reviewed.")
    return
  }
  const token = randomBytes(32).toString("base64url")
  let vite: { middlewares: Parameters<typeof createEditorServer>[0]["devMiddleware"]; close: () => Promise<void> } | undefined
  if (values.dev) {
    const { createServer } = await import("vite")
    const packageRoot = fileURLToPath(new URL("../../", import.meta.url))
    vite = await createServer({
      configFile: resolve(packageRoot, "vite.config.ts"),
      server: { middlewareMode: true, host: "127.0.0.1" },
    })
  }
  const server = createEditorServer({
    store,
    token,
    staticRoot: fileURLToPath(new URL("../client", import.meta.url)),
    devMiddleware: vite?.middlewares,
    debug,
  })
  await new Promise<void>((ready, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", ready)
  })
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Could not start the local server.")
  const url = `http://127.0.0.1:${address.port}/#token=${token}`
  Print.Info(`gt-editor running: ${url}`)
  Print.Info(`Project: ${config.name} - ${project.entries.length} Message`)
  if (!values["no-open"]) {
    await openBrowser(url).catch((error: unknown) =>
      Print.Error("Could not open your browser. Open the URL above manually.", error)
    )
  }
  let closing = false
  const close = () => {
    if (closing) return
    closing = true
    server.close()
    server.closeAllConnections()
    void vite?.close()
  }
  process.once("SIGINT", close)
  process.once("SIGTERM", close)
}

main().catch((error: unknown) => {
  Print.Error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
