import http from "node:http";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as viteBuild } from "vite";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createStudioServer, UI_RESOURCE_URI } from "../dist/server/app.js";
import { MotionStore } from "../dist/server/store.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distUi = path.join(root, "dist", "ui", "index.html");
if (!existsSync(distUi)) {
  console.error("[dev-host] dist/ui/index.html is missing. Run `npm run build` first.");
  process.exit(1);
}

console.log("[dev-host] building host page bundle…");
await viteBuild({
  root,
  configFile: false,
  logLevel: "warn",
  build: {
    outDir: path.join(root, "dist", "devhost"),
    emptyOutDir: true,
    target: "es2022",
    minify: false,
    sourcemap: true,
    lib: {
      entry: path.join(root, "src", "devhost", "host.ts"),
      formats: ["es"],
      fileName: () => "host.js",
    },
  },
});

const dataDir = mkdtempSync(path.join(os.tmpdir(), "lottie-studio-dev-"));
const outputDir = path.join(dataDir, "exports");
const store = new MotionStore({ dataDir });
const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
const mcpServer = createStudioServer({
  store,
  outputDir,
  loadUiHtml: async () => readFileSync(distUi, "utf8"),
});
await mcpServer.connect(serverTransport);
const mcpClient = new Client({ name: "lottie-studio-dev-host", version: "0.1.0" });
await mcpClient.connect(clientTransport);

const tools = new Map();
async function refreshTools() {
  const { tools: list } = await mcpClient.listTools();
  tools.clear();
  for (const tool of list) tools.set(tool.name, tool);
}
await refreshTools();

function visibility(tool) {
  const value = tool?._meta?.ui?.visibility;
  return Array.isArray(value) ? value : ["model", "app"];
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
  });
  res.end(body);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2_000_000) throw new Error("Request body is too large.");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function handleToolCall(source, payload) {
  const name = payload?.name;
  const args = payload?.arguments ?? {};
  if (typeof name !== "string" || name.length === 0) {
    throw httpError(400, "Missing tool name.");
  }
  if (!tools.has(name)) await refreshTools();
  const tool = tools.get(name);
  if (!tool) throw httpError(404, `Unknown tool "${name}".`);
  if (!visibility(tool).includes(source)) {
    throw httpError(403, `Tool "${name}" is not callable by the ${source}.`);
  }
  const result = await mcpClient.callTool({ name, arguments: args });
  return { toolName: name, result };
}

async function handleRequest(req, res) {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (req.method === "GET" && url.pathname === "/") {
    const html = readFileSync(path.join(root, "src", "devhost", "host.html"), "utf8");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(html);
    return;
  }
  if (req.method === "GET" && url.pathname === "/host.js") {
    const file = path.join(root, "dist", "devhost", "host.js");
    if (!existsSync(file)) throw httpError(404, "host.js has not been built.");
    res.writeHead(200, {
      "content-type": "text/javascript; charset=utf-8",
      "cache-control": "no-store",
    });
    res.end(readFileSync(file));
    return;
  }
  if (req.method === "GET" && url.pathname === "/ui/studio.html") {
    const resource = await mcpClient.readResource({ uri: UI_RESOURCE_URI });
    const html = resource.contents?.[0]?.text;
    if (typeof html !== "string") throw httpError(500, "The UI resource returned no HTML.");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(html);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/app-tool") {
    const payload = await readJson(req);
    const response = await handleToolCall("app", payload);
    sendJson(res, 200, response);
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/model-tool") {
    const payload = await readJson(req);
    const response = await handleToolCall("model", payload);
    sendJson(res, 200, response);
    return;
  }
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true });
    return;
  }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("Not found");
}

const httpServer = http.createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    const status = typeof error?.status === "number" ? error.status : 500;
    if (status >= 500) console.error("[dev-host]", error);
    if (!res.headersSent) {
      sendJson(res, status, { error: error instanceof Error ? error.message : String(error) });
    } else {
      res.end();
    }
  });
});

const port = Number(process.env.PORT ?? 8788);
await new Promise((resolve, reject) => {
  httpServer.once("error", reject);
  httpServer.listen(port, "127.0.0.1", resolve);
});

console.log(`[dev-host] open http://127.0.0.1:${port}/`);
console.log(`[dev-host] preview data: ${dataDir}`);
console.log(`[dev-host] exports: ${outputDir}`);

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await new Promise((resolve) => httpServer.close(resolve));
  await mcpClient.close().catch(() => {});
  await mcpServer.close().catch(() => {});
  rmSync(dataDir, { recursive: true, force: true });
  process.exit(0);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
