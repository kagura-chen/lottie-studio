# Lottie Studio — MCP App

**Branded UI micro-motions for coding agents.**

Lottie Studio is an MCP server with an interactive MCP App. The reasoning agent lives in your host
(Claude, ChatGPT, VS Code, Goose, …); Lottie Studio provides the motion engine, a curated template
library, a visual preview you can tune, and production-ready exports.

[![CI](https://github.com/kagura-chen/lottie-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/kagura-chen/lottie-studio/actions/workflows/ci.yml)
[![Release](https://github.com/kagura-chen/lottie-studio/actions/workflows/release.yml/badge.svg)](https://github.com/kagura-chen/lottie-studio/actions/workflows/release.yml)

![Six curated templates](docs/templates-grid.png)

## What it is

The product is built around one loop:

1. The agent calls `create_motion` with a template, the user's brand colors and a few parameters.
2. The host renders the **Lottie Studio** preview inline. The full Lottie JSON never enters the
   model context.
3. The user or agent iterates with `update_motion` / the preview controls.
4. The agent calls `export_motion` to write the Lottie JSON and a typed React component into the
   project, then helps wire it in.

It is deliberately **not**: a built-in chat/agent, an accounts/community/explore product, a full
keyframe editor, or a raw-Lottie editor. It is a narrow tool that turns a brand-aware UI motion into
an asset that lands in the user's project.

## Requirements

- Node.js 20.19+ or 22.12+ (required by the Vite build tool; the server itself runs on Node 20+)
- An [MCP Apps](https://modelcontextprotocol.io/extensions/client-matrix) capable host for the
  interactive preview. Tools still work in hosts that only bridge MCP tools/resources, but those
  hosts get no visual preview.

> **Host note (verified against the installed DSH build):** the DSH MCP client bridges tools and
> resources, but does not render `ui://` MCP Apps. In DSH you can call the tools; use a supporting
> host (or the dev host below) to see and tune the preview. The preview itself makes no external
> network requests; all scripts/styles are inlined and the only requested permission is
> `clipboard-write`.

## From source

```bash
npm install
npm run build          # builds the single-file MCP App UI and the server
npm run preview:host   # http://127.0.0.1:8788
```

`preview:host` is a **development-only simulated host**. It runs the real MCP server over the real
MCP Apps protocol (AppBridge + in-process MCP client), so the whole loop can be exercised without a
host: create a preview, tune it in the app, apply changes, watch the model context update, export,
and ask the simulated agent to integrate it. It is not the product UI.

### From npm

The release workflow publishes the package as **`lottie-studio-mcp`** when the repository's
`NPM_TOKEN` secret is configured (see [CI and releases](#ci-and-releases)). Once a release exists:

```bash
npx -y lottie-studio-mcp --output-dir /absolute/path/to/your/project/lottie-exports
# or
npm install -g lottie-studio-mcp
```

In a host config, use `"command": "npx"` and `"args": ["-y", "lottie-studio-mcp", ...]`, or the
globally installed `lottie-studio-mcp` command, instead of the source path below.

### Connect to a real host

Example for a host that accepts a `command`/`args` MCP server entry (Claude Desktop-style):

```json
{
  "mcpServers": {
    "lottie-studio": {
      "command": "node",
      "args": [
        "/absolute/path/to/lottie-studio/dist/server/index.js",
        "--output-dir",
        "/absolute/path/to/your/project/lottie-exports"
      ],
      "env": {
        "LOTTIE_STUDIO_DATA_DIR": "/absolute/path/to/.lottie-studio"
      }
    }
  }
}
```

Claude Code example:

```bash
claude mcp add lottie-studio -- node /absolute/path/to/lottie-studio/dist/server/index.js \
  --output-dir /absolute/path/to/your/project/lottie-exports
```

Other hosts use their own MCP server registration UI; the command, arguments and environment are
the same. `dist/ui/index.html` must sit next to `dist/server/` (both are produced by
`npm run build`).

With the npm release, the same host entry can be:

```json
{
  "mcpServers": {
    "lottie-studio": {
      "command": "npx",
      "args": [
        "-y",
        "lottie-studio-mcp",
        "--output-dir",
        "/absolute/path/to/your/project/lottie-exports"
      ]
    }
  }
}
```

### CLI

```bash
node dist/server/index.js --help
node dist/server/index.js --version
node dist/server/index.js [--stdio] [--data-dir <dir>] [--output-dir <dir>]
```

| Option | Env | Default | Meaning |
|---|---|---|---|
| `--data-dir` | `LOTTIE_STUDIO_DATA_DIR` | `~/.lottie-studio` | Motion documents (one JSON file per motion). |
| `--output-dir` | `LOTTIE_STUDIO_OUTPUT_DIR` | `./lottie-exports` | Where `export_motion` writes files. Use an absolute path when the host runs the server from an arbitrary working directory. |
| `--stdio` | — | on | Accepted for hosts that pass it explicitly. Stdio is the only transport. |

The server logs diagnostics to **stderr** only; stdout is reserved for MCP.

## Tools

Tool visibility follows the MCP Apps extension: the model only sees tools whose visibility includes
`model`; the preview can call tools whose visibility includes `app`.

| Tool | Visible to | What it does |
|---|---|---|
| `list_motion_templates` | model + app | Lists the six templates with `useWhen`, defaults and parameter schemas. |
| `create_motion` | model + app | Creates a motion from a template, renders the preview. Returns `motionId` + compact summary. |
| `get_motion_summary` | model | Compact current state (spec, params, revision, quality) for editing in later turns. No Lottie JSON. |
| `update_motion` | model + app | Semantic changes (template, brand colors, duration, size, background, easing, loop, template params). Does not open another preview; the open preview refreshes live. Optional `expectedRevision` guards against overwriting newer edits. |
| `list_motions` | model + app | Lists saved motions (most recently updated first) so an earlier one can be reopened. |
| `open_motion` | model + app | Opens an existing motion in the preview (read-only; does not modify it). |
| `export_motion` | model + app | Writes Lottie JSON + (default) a typed React component into the output directory. |
| `get_motion` | app only | Returns the full resolved spec, Lottie JSON and quality report for the preview. Hidden from the model. |
| `wait_motion_events` | app only | Long-poll used by the preview to wait for a newer revision of the open motion. |

Only `create_motion` and `open_motion` attach the preview UI (`_meta.ui.resourceUri`). `update_motion`
never opens a new MCP App view; an already-open view long-polls `wait_motion_events` and refreshes
itself. The tool results return a summary, never the full Lottie JSON; the preview fetches the full
document through the app-only tool. This keeps the document out of the model context and leaves the
animation logic on the server.

### Live sync and revision safety

- The preview applies UI edits with `expectedRevision` equal to the revision it loaded. If the model
  (or another client) changed the motion in the meantime, the server rejects the write with
  `REVISION_CONFLICT` (including `currentRevision` in the structured error) instead of silently
  overwriting it. The preview keeps the user's draft and shows a **Reload latest** banner.
- Model-side updates that arrive while the preview has unsaved edits show a banner rather than
  replacing the draft. Clean previews refresh automatically.
- Model tools can pass `expectedRevision` from `get_motion_summary` to get the same protection.
- The view persists its `motionId` through `ui/set-view-state` when the host supports it, and answers
  `ui/resource-teardown` before the host removes the iframe.

## Templates

All templates render on a 512×512 design box that scales to the requested canvas (short side fit,
centered). FPS is fixed at 30. Duration is 0.4–6s (template default unless set). Brand colors are
`primary`, `secondary`, `accent`; unspecified colors fall back to the template defaults on create and
stick across template changes on update.

| Template | Use when | Parameters (default) | Defaults |
|---|---|---|---|
| `success-check` | Save/payment/upload succeeded | `showRing` (true), `pop` (true), `strokeWidth` 18–64 (36), `ringWidth` 4–24 (14) | 1.4s, loop off, `#10B981` / `#FFFFFF` / `#34D399` |
| `loading-spinner` | Waiting for data | `thickness` 8–36 (18), `arc` 30–90 (70), `showTrack` (true) | 1.0s, loop on, `#6366F1` / `#FFFFFF` / `#A5B4FC` |
| `bell-notification` | Unread/alert/reminder | `swingDeg` 4–30 (14), `badge` (true) | 1.6s, loop off, `#F59E0B` / `#FFFFFF` / `#EF4444` |
| `like-heart` | Favorite/like/save | `burst` (true) | 1.2s, loop off, `#F43F5E` / `#FFFFFF` / `#FB7185` |
| `error-shake` | Validation/request failure | `symbol` (`exclamation`\|`cross`), `showShake` (true) | 1.2s, loop off, `#EF4444` / `#FFFFFF` / `#FCA5A5` |
| `fade-slide-in` | List item/card/toast entering | `card` (true), `direction` (`up`\|`down`), `distance` 8–64 (28) | 1.1s, loop off, `#3B82F6` / `#FFFFFF` / `#93C5FD` |

Shared controls: `name`, `colors`, `durationSec`, `size` (64–1024), `background`
(`"transparent"` or hex), `easing` (`gentle` | `standard` | `snappy`), `loop`, `params`.

## The interactive preview

The MCP App resource is `ui://lottie-studio/studio.html` (`text/html;profile=mcp-app`, single
self-contained HTML file). It is attached to `create_motion` and `open_motion` through
`_meta.ui.resourceUri`.

What the preview does:

- Renders the Lottie animation with `lottie-web` (SVG player), with play/pause, restart, scrub,
  speed (0.5×/1×/2×) and a checker/light/dark stage backdrop.
- Light adjustment: template switcher, three brand colors, duration, canvas size, easing,
  background (including custom), loop, and the template's own options.
- **Apply** calls `update_motion`, then reloads via `get_motion`, then calls
  `ui/update-model-context` so the agent knows what the user changed.
- **Live updates**: a hidden app-only long-poll (`wait_motion_events`) refreshes the preview when the
  model edits the same motion. Unsaved edits are preserved and surfaced with a **Reload latest**
  banner; stale Apply attempts fail with `REVISION_CONFLICT` and also offer a reload.
- **Export** calls `export_motion` and shows file paths + the generated component source (with a
  copy button).
- **Ask agent to integrate** exports if needed and sends a user-role message via `ui/message`, so
  the host agent picks up the integration work.
- Fullscreen support via `ui/request-display-mode` when the host offers it.
- Honors `prefers-reduced-motion` by showing the last frame until the user presses play.
- Reflects host theme/style variables where the host provides them.

The full Lottie JSON is loaded only through the app-only `get_motion` tool. The MCP App resource
declares an empty CSP allowlist (no external connections/resources) and requests only
`clipboard-write`.

## Exports

`export_motion` writes into the configured output directory:

```
<outputDir>/
  <slug>.json        # Lottie 5.12.2 animation
  <slug>.tsx         # React component, imports lottie-web and the JSON (format: "react")
```

- `format`: `"react"` (default) or `"json"`.
- `fileName`: optional base name (`[a-z0-9][a-z0-9-]{0,39}`).
- `subdir`: optional relative subdirectory; path traversal is rejected.
- The React component includes a typed props interface, a `prefers-reduced-motion` fallback,
  `loop`/`speed`/`autoplay`/`label` props, and an accessible `role="img"`.
- If no `fileName` is given and the default name already exists, a short motion-id suffix is added
  instead of overwriting another motion's export.

The model sees the absolute paths and a short note; the full component source is in
`structuredContent` for the app/model as needed. The generated component requires `lottie-web` in
the consuming project (the JSON itself has no runtime dependency beyond a Lottie player).

## Development

```bash
npm run build        # UI (dist/ui/index.html) + server (dist/server)
npm run preview:host # simulated host over the real protocol (needs a build first)
npm test             # core + MCP server + built-UI protocol tests (vitest)
npm run typecheck
npm run dev          # run the server from TypeScript (tsx), UI from dist/
npm run dev:ui       # Vite dev server for the preview HTML
```

Source layout:

```
src/core/       motion content, templates, Lottie compiler, SVG-path converter, quality checks
src/server/     MCP server (tools/resources), file store, exporters, formatters
src/app/        MCP App preview (vanilla TS + lottie-web, Vite single-file build)
src/devhost/    browser host simulator used by scripts/dev-host.mjs
scripts/        dev host launcher
tests/          core + server integration tests, plus the built-UI protocol test (jsdom host)
docs/           rendered template reference
```

The core compiles templates to Lottie without a browser. The generated animations are verified by
rendering them with the real `lottie-web` player in a DOM and rasterizing a frame (the images in
`docs/` were produced that way). The built preview bundle is also exercised end-to-end with a mock
MCP Apps host (initialize → tool result → app tool calls → update-model-context → export →
ui/message → teardown), including live refresh and revision conflicts. The UI protocol test reads
`dist/ui/index.html`, so run `npm run build` before `npm test` to include it (CI and the release
workflow build first); without a build that test is skipped.

### CI and releases

- `.github/workflows/ci.yml` runs `npm ci`, typecheck, the production build and tests on every
  push to `main` and pull request.
- `.github/workflows/release.yml` runs on `v*` tags. It checks that the tag matches
  `package.json`'s version, runs the same checks, builds, packs the npm tarball, creates a GitHub
  Release with the tarball attached, and publishes to npm when `NPM_TOKEN` is configured.

To cut a release:

```bash
# bump the version (creates a commit and a vX.Y.Z tag)
npm version patch
git push && git push --tags
```

Add an `NPM_TOKEN` repository secret (an npm token with publish rights for `lottie-studio-mcp`) to
enable the npm publish step. Without it, the workflow still creates the GitHub Release and skips
npm publishing with a notice. The package manifest (`files`, `bin`, `prepack`) is set up so the
tarball contains the built UI/server and only the runtime files.

### How the pieces fit

```
Host agent / model
  ├─ tools/call: list_motion_templates, create_motion, get_motion_summary,
  │              list_motions, open_motion, update_motion, export_motion
  │        │
  │        ▼
  │   MCP server (stdio) ── MotionStore (JSON files) ── core (templates → Lottie) ── export writer
  │        │
  └─ renders ui://lottie-studio/studio.html (MCP App)
           ├─ app-only get_motion → full Lottie JSON + quality
           ├─ app-only wait_motion_events → live refresh on newer revisions
           ├─ update_motion → semantic edits
           ├─ ui/set-view-state → remembers the motionId
           ├─ ui/update-model-context → tells the model what the user tuned
           ├─ ui/message → hands integration back to the agent
           └─ export_motion → files in the output directory
```

## Known limits and next steps

- **Templates, not arbitrary authoring.** Six curated scenes; structural edits happen through
  template params / semantic update fields. Raw Lottie JSON stays an implementation detail.
- **Local stdio only.** No hosted HTTP transport, OAuth, or manifest/marketplace packaging yet.
- **Export formats are Lottie JSON + React TSX.** GIF/APNG/MP4 render farms are not built.
- **Single-process file store.** Concurrent server processes sharing one data directory are not
  coordinated; live events and revision waits are in-process only. One server instance sees its own
  updates reliably; multiple host processes sharing a data directory do not live-sync with each
  other. Writes are atomic (temp file + rename).
- **No own accounts/community/explore**, by product decision. If those are wanted later, they belong
  in a separate web surface, not in the MCP server.

See [PRODUCT.md](PRODUCT.md) for the product thesis and non-goals behind these choices.

## License

MIT
