import { createHash, timingSafeEqual } from "node:crypto"
import { readFile, stat } from "node:fs/promises"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { extname, resolve } from "node:path"
import { inside } from "./config.js"
import { EditorError, type ProjectStore } from "./store.js"
import type { SaveRequest } from "../shared/types.js"

const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".ico": "image/x-icon",
}

function json(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" })
  res.end(JSON.stringify(data))
}

async function body(req: IncomingMessage): Promise<SaveRequest> {
  if (!req.headers["content-type"]?.startsWith("application/json")) throw new EditorError("Use application/json.", 415)
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > 2 * 1024 * 1024) throw new EditorError("Request is too large.", 413)
    chunks.push(Buffer.from(chunk))
  }
  const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"))
  if (
    !parsed ||
    typeof parsed.locale !== "string" ||
    typeof parsed.hash !== "string" ||
    typeof parsed.revision !== "string" ||
    typeof parsed.reviewed !== "boolean"
  ) {
    throw new EditorError("Invalid save request.")
  }
  return parsed
}

interface ServerOptions {
  token: string
  store: ProjectStore
  staticRoot: string
  debug?: (message: string) => void
  devMiddleware?: (req: IncomingMessage, res: ServerResponse, next: () => void) => void
}

export function createEditorServer(options: ServerOptions) {
  const expectedToken = createHash("sha256").update(options.token).digest()
  const server = createServer((req, res) => {
    void handle(req, res).catch((error: unknown) => {
      if (res.headersSent) {
        res.end()
        return
      }
      const status = error instanceof EditorError ? error.status : error instanceof SyntaxError ? 400 : 500
      options.debug?.(`Request failed (${status}): ${error instanceof Error ? error.message : "Unexpected error."}`)
      json(res, status, { error: error instanceof Error ? error.message : "Unexpected error." })
    })
  })

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const address = server.address()
    const port = address && typeof address !== "string" ? address.port : 0
    const origin = `http://127.0.0.1:${port}`
    // Validate Host as well as Origin to prevent DNS rebinding.
    if (req.headers.host !== `127.0.0.1:${port}`) throw new EditorError("Invalid host.", 403)
    if (req.headers.origin && req.headers.origin !== origin) throw new EditorError("Invalid origin.", 403)
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.setHeader("Referrer-Policy", "no-referrer")
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin")
    const url = new URL(req.url ?? "/", origin)
    if (url.pathname.startsWith("/api/")) {
      const received = req.headers.authorization?.replace(/^Bearer /, "") ?? ""
      const actualToken = createHash("sha256").update(received).digest()
      if (!received || !timingSafeEqual(expectedToken, actualToken))
        throw new EditorError("Invalid editor session. Open the URL printed by the CLI.", 401)
      if (req.method === "GET" && url.pathname === "/api/project") {
        const project = await options.store.project()
        options.debug?.(`Loaded project: ${project.entries.length} messages`)
        return json(res, 200, project)
      }
      if (req.method === "POST" && url.pathname === "/api/rescan") {
        const project = await options.store.project(true)
        options.debug?.(`Rescanned project: ${project.entries.length} messages`)
        return json(res, 200, project)
      }
      if (req.method === "GET" && url.pathname === "/api/locale") {
        const locale = await options.store.locale(url.searchParams.get("locale") ?? "")
        options.debug?.(`Loaded catalog ${locale.locale}: ${locale.reviewed.length} reviewed messages`)
        return json(res, 200, locale)
      }
      if (req.method === "POST" && url.pathname === "/api/save") {
        const request = await body(req)
        const locale = await options.store.save(request)
        options.debug?.(`Saved translation ${request.locale}/${request.hash}: reviewed=${request.reviewed}`)
        return json(res, 200, locale)
      }
      throw new EditorError("Unknown editor endpoint.", 404)
    }
    if (req.method !== "GET" && req.method !== "HEAD") throw new EditorError("Method not allowed.", 405)
    if (options.devMiddleware) {
      options.devMiddleware(req, res, () => {
        if (!res.headersSent) json(res, 404, { error: "Not found." })
      })
      return
    }
    const pathname = decodeURIComponent(url.pathname)
    const file = resolve(options.staticRoot, `.${pathname === "/" ? "/index.html" : pathname}`)
    if (!inside(options.staticRoot, file)) throw new EditorError("Not found.", 404)
    try {
      if (!(await stat(file)).isFile()) throw new Error("Not a file")
      const content = await readFile(file)
      res.writeHead(200, {
        "Content-Type": mime[extname(file)] ?? "application/octet-stream",
        "Cache-Control": "no-cache",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      })
      res.end(req.method === "HEAD" ? undefined : content)
    } catch {
      throw new EditorError("UI assets not found. Run npm run build before starting the packaged CLI.", 404)
    }
  }
  return server
}
