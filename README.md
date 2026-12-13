# GT Editor

A local translation workbench for `gt-react` and `gt-node` projects.
Browse messages by file and enclosing component/function, edit text and JSX,
and save GT-compatible catalogs directly to your repository.

No GT account, API key, uploads, AI translation, or CDN is required.

## Run

Requires Node.js 22 or newer and a project with `gt.config.json`.

Once published to npm:

```sh
npx @starlightv-org/gt-editor /path/to/your/project
```

From a project directory, `npx @starlightv-org/gt-editor` uses the current directory.
Your default browser opens the localhost URL automatically. Keep the terminal
running while editing. Press Ctrl+C to stop the server. If browser launch is
unavailable, open the printed URL manually.

The CLI accepts:

```text
gt-editor [project-directory]
  --config, -c  Config path relative to the project, default gt.config.json
  --port, -p    Local port, default 0 for an available port
  --no-open     Print the local URL without launching a browser
  --check-reviewed  Check review state without starting the UI or server
  --verbose, -v  Log debug information for saves, catalog loads, rescans, and errors
  --help, -h    Show usage
```

Your config needs a default language, target languages, source globs, and a
local catalog output:

```json
{
  "defaultLocale": "en",
  "locales": ["de", "fr"],
  "src": ["src/**/*.{ts,tsx}", "main/**/*.{ts,tsx}", "!**/*.test.ts"],
  "files": {
    "gt": { "output": "translations/[locale].json" }
  }
}
```

Source and catalog paths are resolved from the project directory.
The config is read as JSON, not executed.

For CI, run `gt-editor --check-reviewed` with an optional project directory
and `--config` path. It exits with status 0 when every current message in
every target locale has a valid review, or 1 for unreviewed translations
or errors. Missing translations and reviews invalidated by source or
translation changes fail the check. A project with no messages passes.
This command does not open a browser, start a server, or write files.
Commit `.gt-editor/reviews/` alongside your catalogs so CI can read the
review fingerprints.

## Editing

- **Source explorer:** folders, files, enclosing components/functions, and
  their extracted messages. Shared messages can appear at multiple locations.
- **Resizable panels:** drag either sidebar divider or use its arrow keys.
  The source explorer has a 180px minimum, the message list has a 220px minimum,
  and resizing reserves 320px for the translation pane. Double-click a divider
  to reset it. Widths are stored for the current browser origin.
- **Git status:** file badges show staged/working-tree changes and untracked
  files. Tree file names, icons, and component names use green for new files,
  amber for modified files, blue for renames, and red for deletions or conflicts.
  Clean files keep their normal colors.
  Select **Changed**, **New**, or both to filter source files and messages.
  Status refreshes on **Rescan**. Git is optional and its index is never changed.
- **Search:** source text, translations, component names, paths, and hashes.
- **Create translations:** missing entries start from the source text.
  Saving creates the target catalog if it does not exist.
- **Inline editor:** edit the entire translation in one rich text box. Variables
  render as inline chips and are listed as clickable buttons below it. Use
  **Ctrl+Space** for suggestions, **↑/↓** to navigate, **Enter/Tab** to insert, and
  **Escape** to dismiss. Clicking an existing JSX variable selects it rather
  than duplicating its GT identity.
- **JSX:** nested markup is represented by paired inline element markers.
  GT element IDs, variable identities, and branch metadata are validated
  before saving.
- **ICU:** edit the complete message or individual plural/select branches.
  Syntax and variables are validated both in the browser and on the server.
- **Preview:** allowlisted JSX formatting and local ICU sample values.
  This is not a live preview of your application. Application components
  and event handlers are never mounted. Number/date preview styles are
  simplified; the saved ICU syntax is unchanged.
- **GT JSON:** advanced editing of the original wire format, with the same
  structural validation.
- **Reviewed:** explicitly confirm translations that intentionally match the
  source. Review metadata stays outside your runtime catalogs.

Ctrl/Cmd+S saves the selected translation. Ctrl/Cmd+Shift+S saves all drafts
across target languages. If a save fails, remaining drafts stay unsaved.
Ctrl/Cmd+Space outside text fields marks the current translation as reviewed
in its draft and selects the next message in the filtered list. Save the
drafts to persist those reviews. Inside the translation editor, Ctrl+Space
still opens variable suggestions. Ctrl/Cmd+K focuses search.
Drafts stay in memory while switching messages and languages. Closing or
reloading the page warns about unsaved edits; drafts are not persisted
across a browser restart.

Use **Reload catalog** after edits from another editor. Use **Rescan** after
source changes. Both actions ask before discarding unsaved edits.

## Files and safety

GT Editor only saves to target catalogs configured by `files.gt.output`.
It does not rewrite source code, the source-language catalog, your GT
configuration, or unrelated catalog entries.

- Catalog saves use a temporary file and atomic rename.
- A content revision rejects stale saves and concurrent-tab overwrites.
- Changes to scanned source files require a rescan before saving.
- The previous catalog is backed up to `.gt-editor/backups/<locale>.json`.
- Review fingerprints live in `.gt-editor/reviews/<locale>.json`.
  Changing source text or translations invalidates the corresponding review.
- Catalog paths, backups, and sidecars cannot escape the project through
  `..` or directory symlinks. `.gt-editor` is reserved for editor data.

Add `.gt-editor/` to your project's `.gitignore` for machine-local metadata.
Alternatively, commit just its review sidecars if you want to share review
state with teammates. Commit the actual translation JSON files as usual.

The HTTP server binds only to `127.0.0.1`. API requests require a random
per-process token. The browser removes the token from the URL and keeps it
in tab-scoped session storage. Host/Origin checks prevent other websites
from using the local API. The tool does not read cloud credentials.

## GT compatibility

Extraction uses GT's own internal extractor, pinned to **GT 2.29.0**, so hashes
and JSX wire data come from GT rather than a second hashing implementation.
React and Node imports are scanned separately and merged, including shared
`gt-i18n` message markers.

The version-sensitive imports are isolated in `src/server/gt-adapter.ts`.
Upgrade that adapter and its tests together when upgrading GT. This first
release targets `gt-react`/`gt-node` source projects, not Vue, Python, or
React Native applications.

JSON dictionaries are supported through `dictionary` or the conventional
`dictionary.json` / `src/dictionary.json` paths. JavaScript and TypeScript
dictionaries are skipped with a notice instead of executing their code.
Component names are inferred through static source parsing; module-level
strings and locations without a named enclosing function appear as `Module`.

## Develop and link locally

```sh
bun install
bun run typecheck
bun run test
bun run build
bun link
```

Then in the project you want to translate:

```sh
bun link @starlightv-org/gt-editor
bunx --no-install gt-editor .
```

For frontend development from this repository:

```sh
bun run dev -- /path/to/your/project
```

Development uses Vite middleware on the same local server as the API.
Production uses the built static UI and does not require Vite at runtime.

## Package

```sh
npm pack
```

The tarball includes the built CLI, shared validation code, static UI, fonts,
README, and license. Frontend tooling is development-only. This repository
does not publish automatically; `npm pack` creates a local test tarball.

GT Editor is an independent tool, not an official General Translation product.
