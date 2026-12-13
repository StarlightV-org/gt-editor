import { createHash, randomBytes } from "node:crypto"
import { mkdir, readFile, rename, rm, open } from "node:fs/promises"
import { dirname } from "node:path"
import { confinedPath, type EditorConfig } from "./config.js"
import { extractProject } from "./gt-adapter.js"
import {
  isObject,
  type Catalog,
  type Entry,
  type Json,
  type LocaleSnapshot,
  type ProjectSnapshot,
  type SaveRequest,
} from "../shared/types.js"
import { validateTranslation } from "../shared/validation.js"

export class EditorError extends Error {
  constructor(
    message: string,
    public status = 400
  ) {
    super(message)
  }
}

const digest = (text: string) => createHash("sha256").update(text).digest("hex")
const fingerprint = (value: Json) => digest(JSON.stringify(value))

async function optionalRead(path: string): Promise<string> {
  try {
    return await readFile(path, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return ""
    throw error
  }
}

async function atomicWrite(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temporary = `${path}.${randomBytes(8).toString("hex")}.tmp`
  try {
    const handle = await open(temporary, "wx", 0o600)
    try {
      await handle.writeFile(content, "utf8")
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
}

type Reviews = Record<string, { source: string; target: string }>

export class ProjectStore {
  private snapshot?: ProjectSnapshot
  private sourceDigests = new Map<string, string>()
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    public readonly config: EditorConfig,
    private readonly extractor = extractProject
  ) {}

  async project(refresh = false): Promise<ProjectSnapshot> {
    if (!this.snapshot || refresh) {
      const snapshot = await this.extractor(this.config)
      const hashes = new Map<string, string>()
      for (const file of new Set(snapshot.entries.flatMap((entry) => entry.locations.map((location) => location.file)))) {
        const path = await confinedPath(this.config.root, file)
        hashes.set(path, digest(await readFile(path, "utf8")))
      }
      this.sourceDigests = hashes
      this.snapshot = snapshot
    }
    return this.snapshot
  }

  private async paths(locale: string) {
    if (!this.config.locales.includes(locale)) throw new EditorError("Unknown or read-only locale.")
    return {
      catalog: await confinedPath(this.config.root, this.config.output.replaceAll("[locale]", locale)),
      reviews: await confinedPath(this.config.root, `.gt-editor/reviews/${locale}.json`),
      backup: await confinedPath(this.config.root, `.gt-editor/backups/${locale}.json`),
    }
  }

  private async read(locale: string) {
    const paths = await this.paths(locale)
    const [raw, reviewsRaw] = await Promise.all([optionalRead(paths.catalog), optionalRead(paths.reviews)])
    const parsed: unknown = raw ? JSON.parse(raw.replace(/^\uFEFF/, "")) : {}
    if (!isObject(parsed)) throw new EditorError("The target catalog must be a JSON object.")
    const reviews: Reviews = reviewsRaw ? JSON.parse(reviewsRaw) : {}
    if (!isObject(reviews)) throw new EditorError("The review sidecar must be a JSON object.")
    return { paths, raw, reviewsRaw, catalog: parsed as Catalog, reviews, revision: digest(`${raw}\0${reviewsRaw}`) }
  }

  async locale(locale: string): Promise<LocaleSnapshot> {
    const state = await this.read(locale)
    const project = await this.project()
    const reviewed = project.entries
      .filter((entry) => {
        const review = state.reviews[entry.hash]
        return (
          review?.source === fingerprint(entry.source) &&
          state.catalog[entry.hash] !== undefined &&
          review.target === fingerprint(state.catalog[entry.hash])
        )
      })
      .map((entry) => entry.hash)
    return { locale, catalog: state.catalog, revision: state.revision, reviewed }
  }

  // Serialize writes from all tabs. The revision is checked again inside the
  // queue, preventing a second request from overwriting the first one.
  save(request: SaveRequest): Promise<LocaleSnapshot> {
    const job = this.queue.then(() => this.saveInternal(request))
    this.queue = job.catch(() => undefined)
    return job
  }

  private async saveInternal(request: SaveRequest): Promise<LocaleSnapshot> {
    const project = await this.project()
    const entry: Entry | undefined = project.entries.find((item) => item.hash === request.hash)
    if (!entry) throw new EditorError("Unknown message. Rescan the project first.")
    if (request.value === undefined) throw new EditorError("A translation value is required.")
    const errors = validateTranslation(entry, request.value)
    if (errors.length) throw new EditorError(errors.join("\n"), 422)
    for (const [file, hash] of this.sourceDigests) {
      if (digest(await optionalRead(file)) !== hash) {
        throw new EditorError("Source files changed. Rescan the project before saving.", 409)
      }
    }
    const state = await this.read(request.locale)
    if (state.revision !== request.revision) {
      throw new EditorError("This catalog changed on disk or in another tab. Reload the catalog before saving.", 409)
    }
    state.catalog[entry.hash] = request.value
    if (request.reviewed) state.reviews[entry.hash] = { source: fingerprint(entry.source), target: fingerprint(request.value) }
    else delete state.reviews[entry.hash]
    const indent = state.raw.match(/\n([ \t]+)"/)?.[1] ?? "  "
    const newline = state.raw.includes("\r\n") ? "\r\n" : "\n"
    const next = `${JSON.stringify(state.catalog, null, indent)}\n`.replaceAll("\n", newline)
    if (state.raw) await atomicWrite(state.paths.backup, state.raw)
    // Detect external changes that happened while preparing the backup.
    if ((await this.read(request.locale)).revision !== state.revision) {
      throw new EditorError("The catalog changed while saving. Reload and try again.", 409)
    }
    await atomicWrite(state.paths.catalog, next)
    await atomicWrite(state.paths.reviews, `${JSON.stringify(state.reviews, null, 2)}\n`)
    return this.locale(request.locale)
  }
}
