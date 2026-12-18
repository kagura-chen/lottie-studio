import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function moduleDir(): string {
  return path.dirname(fileURLToPath(import.meta.url));
}

/** Locate the built single-file preview UI. */
export function findUiHtml(): string | undefined {
  const fromEnv = process.env.LOTTIE_STUDIO_UI_HTML;
  if (fromEnv && existsSync(fromEnv)) return path.resolve(fromEnv);
  const dir = moduleDir();
  const candidates = [
    // Bundled server: dist/server.js -> dist/ui/index.html
    path.resolve(dir, "ui/index.html"),
    // Running from src/server via tsx -> <project>/dist/ui/index.html
    path.resolve(dir, "../../dist/ui/index.html"),
    // Running from a project directory
    path.resolve(process.cwd(), "dist/ui/index.html"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

export const MISSING_UI_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Lottie Studio</title>
    <style>
      body { font: 14px/1.5 ui-sans-serif, system-ui, sans-serif; margin: 0; padding: 24px; color: #111827; }
      code { background: #f3f4f6; padding: 2px 6px; border-radius: 4px; }
    </style>
  </head>
  <body>
    <h1>Lottie Studio UI is not built</h1>
    <p>Run <code>npm run build</code> in the lottie-studio project, then reconnect this MCP server.</p>
    <p>The MCP tools still work; only the interactive preview is unavailable.</p>
  </body>
</html>
`;

/** Returns a loader that reads the built UI on each resource read. */
export function uiHtmlLoader(): () => Promise<string> {
  const file = findUiHtml();
  if (!file) {
    process.stderr.write(
      "[lottie-studio] Preview UI not found. Run `npm run build:ui` (or `npm run build`) to enable the interactive preview.\n",
    );
    return async () => MISSING_UI_HTML;
  }
  return async () => readFileSync(file, "utf8");
}
