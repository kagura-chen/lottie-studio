import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";

interface ToolCallResult {
  content?: unknown;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  [key: string]: unknown;
}

interface ModelCall {
  toolName: string;
  toolInput: Record<string, unknown>;
  toolResult: ToolCallResult;
}

interface DevHostLogEntry {
  kind: string;
  text: string;
}

const templateSelect = document.getElementById("template-select") as HTMLSelectElement;
const createBtn = document.getElementById("create-btn") as HTMLButtonElement;
const modelUpdateBtn = document.getElementById("model-update-btn") as HTMLButtonElement;
const frameHost = document.getElementById("frame-host") as HTMLElement;
const logEl = document.getElementById("agent-log") as HTMLElement;
const statusEl = document.getElementById("status") as HTMLElement;

const logs: DevHostLogEntry[] = [];
let bridge: AppBridge | null = null;
let frame: HTMLIFrameElement | null = null;
let currentMotionId: string | null = null;
let busy = false;

function log(kind: string, text: string): void {
  logs.push({ kind, text });
  const entry = document.createElement("div");
  entry.className = `log-entry ${kind}`;
  entry.textContent = `[${kind}] ${text}`;
  logEl.prepend(entry);
}

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  return data;
}

async function modelCall(name: string, args: Record<string, unknown>): Promise<ModelCall> {
  log("model", `${name} ${JSON.stringify(args)}`);
  const response = await postJson<{ result: ToolCallResult; toolName: string }>("/api/model-tool", {
    name,
    arguments: args,
  });
  return { toolName: response.toolName, toolInput: args, toolResult: response.result };
}

function toolResultText(result: ToolCallResult): string {
  if (!Array.isArray(result.content)) return "";
  return result.content
    .filter((block): block is { type: string; text?: string } => {
      return typeof block === "object" && block !== null && "type" in block;
    })
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

async function teardownCurrent(): Promise<void> {
  if (bridge) {
    try {
      await bridge.teardownResource({ reason: "host replaced the preview" });
    } catch {
      // The view may not have finished initializing.
    }
    try {
      await bridge.close();
    } catch {
      // Already closed.
    }
    bridge = null;
  }
  frame = null;
}

async function mountPreview(call: ModelCall): Promise<void> {
  await teardownCurrent();
  const motionId = call.toolResult.structuredContent?.motionId;
  currentMotionId = typeof motionId === "string" ? motionId : null;

  const iframe = document.createElement("iframe");
  iframe.id = "app-frame";
  iframe.title = "Lottie Studio preview (MCP App)";
  iframe.src = `/ui/studio.html?t=${Date.now()}`;
  iframe.setAttribute("sandbox", "allow-scripts allow-same-origin");
  iframe.style.width = "100%";
  iframe.style.height = "760px";
  iframe.style.border = "0";
  iframe.style.background = "transparent";
  frameHost.replaceChildren(iframe);
  frame = iframe;

  const hostContext = {
    theme: "light" as const,
    displayMode: "inline" as const,
    availableDisplayModes: ["inline", "fullscreen"] as Array<"inline" | "fullscreen">,
    containerDimensions: { width: 1000, maxHeight: 1200 },
    locale: navigator.language,
    platform: "web" as const,
  };

  const currentBridge = new AppBridge(
    null,
    { name: "Lottie Studio Dev Host", version: "0.1.0" },
    { openLinks: {}, serverTools: {}, serverResources: {}, logging: {} },
    { hostContext },
  );
  currentBridge.oncalltool = async (params) => {
    log("app-tool", `${params.name} ${JSON.stringify(params.arguments ?? {})}`);
    const response = await postJson<{ result: ToolCallResult }>("/api/app-tool", {
      name: params.name,
      arguments: params.arguments ?? {},
    });
    return response.result as never;
  };
  currentBridge.onupdatemodelcontext = async (params) => {
    log("context", JSON.stringify(params));
    return {};
  };
  currentBridge.onmessage = async (params) => {
    log("message", JSON.stringify(params));
    return {};
  };
  currentBridge.onrequestdisplaymode = async ({ mode }) => {
    log("display-mode", mode);
    if (frame) frame.style.height = mode === "fullscreen" ? "940px" : "760px";
    return { mode };
  };
  currentBridge.onsizechange = ({ height }) => {
    if (frame) frame.style.height = `${Math.max(360, Math.min(1400, Math.ceil(height ?? 0)))}px`;
  };
  currentBridge.onloggingmessage = (params) => {
    log("app-log", JSON.stringify(params));
  };
  currentBridge.onopenlink = async ({ url }) => {
    window.open(url, "_blank", "noopener");
    return {};
  };
  currentBridge.oninitialized = async () => {
    log("initialized", `${call.toolName} -> view ready`);
    try {
      await currentBridge.sendToolInput({ arguments: call.toolInput });
      await currentBridge.sendToolResult(call.toolResult as never);
    } catch (error) {
      log("error", `Could not deliver tool result: ${String(error)}`);
    }
  };
  bridge = currentBridge;

  const transport = new PostMessageTransport(iframe.contentWindow!, iframe.contentWindow!);
  await currentBridge.connect(transport);
  log("mounted", `${call.toolName} (motionId ${currentMotionId ?? "n/a"})`);
  if (call.toolResult.isError) {
    log("error", toolResultText(call.toolResult) || "Tool returned an error");
  }
  setStatus(
    currentMotionId
      ? `Showing ${currentMotionId}` + (call.toolResult.isError ? " (tool error)" : "")
      : "Waiting for the view",
  );
}

async function createPreview(): Promise<void> {
  if (busy) return;
  busy = true;
  createBtn.disabled = true;
  modelUpdateBtn.disabled = true;
  setStatus("Calling create_motion…");
  try {
    const call = await modelCall("create_motion", { templateId: templateSelect.value });
    if (call.toolResult.isError) {
      log("error", toolResultText(call.toolResult));
      setStatus("create_motion failed");
      return;
    }
    await mountPreview(call);
  } catch (error) {
    log("error", String(error));
    setStatus("Failed to create preview");
  } finally {
    busy = false;
    createBtn.disabled = false;
    modelUpdateBtn.disabled = false;
  }
}

async function modelUpdate(): Promise<void> {
  if (busy || !currentMotionId) return;
  busy = true;
  createBtn.disabled = true;
  modelUpdateBtn.disabled = true;
  try {
    const call = await modelCall("update_motion", {
      motionId: currentMotionId,
      changes: {
        colors: { accent: "#22c55e" },
        durationSec: 1.8,
      },
    });
    if (call.toolResult.isError) {
      log("error", toolResultText(call.toolResult));
      setStatus("update_motion failed");
      return;
    }
    const revision = call.toolResult.structuredContent?.revision;
    log("update", `update_motion -> rev ${String(revision ?? "?")}; the open preview should refresh live`);
    setStatus(
      `Model updated ${currentMotionId}${typeof revision === "number" ? ` (rev ${revision})` : ""}`,
    );
  } catch (error) {
    log("error", String(error));
  } finally {
    busy = false;
    createBtn.disabled = false;
    modelUpdateBtn.disabled = false;
  }
}

async function boot(): Promise<void> {
  createBtn.addEventListener("click", () => {
    void createPreview();
  });
  modelUpdateBtn.addEventListener("click", () => {
    void modelUpdate();
  });
  try {
    setStatus("Loading templates…");
    const templatesCall = await modelCall("list_motion_templates", {});
    if (templatesCall.toolResult.isError) {
      throw new Error(toolResultText(templatesCall.toolResult));
    }
    const templates = (templatesCall.toolResult.structuredContent?.templates ?? []) as Array<{
      id: string;
      name: string;
    }>;
    templateSelect.replaceChildren();
    for (const template of templates) {
      const option = document.createElement("option");
      option.value = template.id;
      option.textContent = `${template.name} (${template.id})`;
      templateSelect.append(option);
    }
    const preferred = new URLSearchParams(location.search).get("template");
    if (preferred && templates.some((template) => template.id === preferred)) {
      templateSelect.value = preferred;
    } else if (templates.some((template) => template.id === "success-check")) {
      templateSelect.value = "success-check";
    }
    await createPreview();
  } catch (error) {
    log("error", String(error));
    setStatus("Could not start the dev host");
  }
}

function exposeDevApi(): void {
  (window as unknown as Record<string, unknown>).__devhost = {
    logs,
    get motionId() {
      return currentMotionId;
    },
    createPreview,
    modelCall,
    mountPreview,
    setTemplate(templateId: string) {
      templateSelect.value = templateId;
    },
  };
}

exposeDevApi();
void boot();
