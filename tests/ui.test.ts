import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createStudioServer } from "../src/server/app.js";
import { MotionStore } from "../src/server/store.js";

type ToolResult = Awaited<ReturnType<Client["callTool"]>>;

const uiPath = path.resolve(process.cwd(), "dist/ui/index.html");
// The UI protocol test runs against the built single-file app. `npm run build`
// before `npm test` in CI; locally it is skipped until the UI has been built.
const describeUi = existsSync(uiPath) ? describe : describe.skip;

const CANVAS_STUB = {
  fillStyle: "",
  strokeStyle: "",
  globalAlpha: 1,
  fillRect() {},
  clearRect() {},
  drawImage() {},
  save() {},
  restore() {},
  beginPath() {},
  closePath() {},
  moveTo() {},
  lineTo() {},
  arc() {},
  fill() {},
  stroke() {},
  measureText() {
    return { width: 0 };
  },
};

interface HostLog {
  toolCalls: Array<{ name: string; arguments?: Record<string, unknown> }>;
  contextUpdates: unknown[];
  messages: unknown[];
  displayModes: unknown[];
  viewStates: unknown[];
}

function createHostHarness(
  client: Client,
  created: ToolResult,
) {
  const html = readFileSync(uiPath, "utf8");
  const scriptMatch = html.match(/<script[^>]*type="module"[^>]*>([\s\S]*?)<\/script>/);
  if (!scriptMatch) throw new Error("Could not find the inlined UI module script.");
  const bundle = scriptMatch[1] ?? "";
  const htmlWithoutScript = html.replace(scriptMatch[0], "");
  const dom = new JSDOM(htmlWithoutScript, {
    runScripts: "outside-only",
    pretendToBeVisual: true,
    url: "http://localhost/",
  });
  const win = dom.window as unknown as Window & typeof globalThis & { eval(code: string): unknown };
  const doc = dom.window.document;

  Object.defineProperty(win.HTMLCanvasElement.prototype, "getContext", {
    value: () => CANVAS_STUB,
    configurable: true,
  });
  win.matchMedia = (() => ({
    matches: false,
    media: "",
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  })) as unknown as typeof win.matchMedia;
  win.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  if (typeof win.structuredClone !== "function") {
    win.structuredClone = globalThis.structuredClone;
  }
  if (typeof win.crypto.randomUUID !== "function") {
    Object.defineProperty(win.crypto, "randomUUID", {
      value: () => globalThis.crypto.randomUUID(),
      configurable: true,
    });
  }
  Object.defineProperty(win.navigator, "clipboard", {
    value: { writeText: async () => {} },
    configurable: true,
  });

  const consoleErrors: string[] = [];
  const consoleSink = win.console as unknown as Record<string, (...args: unknown[]) => void>;
  consoleSink.debug = () => {};
  consoleSink.log = () => {};
  consoleSink.info = () => {};
  consoleSink.error = (...args: unknown[]) => {
    consoleErrors.push(args.map((value) => String(value)).join(" "));
  };

  const hostLog: HostLog = {
    toolCalls: [],
    contextUpdates: [],
    messages: [],
    displayModes: [],
    viewStates: [],
  };
  const pendingHostRequests = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  let nextHostRequestId = 1000;
  let toolResultSent = false;

  const sendToUi = (message: unknown): void => {
    win.dispatchEvent(
      new win.MessageEvent("message", {
        data: message,
        origin: "http://localhost",
        source: win,
      }),
    );
  };
  const respond = (id: unknown, result: unknown): void => {
    sendToUi({ jsonrpc: "2.0", id, result });
  };
  const respondError = (id: unknown, code: number, message: string): void => {
    sendToUi({ jsonrpc: "2.0", id, error: { code, message } });
  };

  win.addEventListener("message", (event) => {
    const message = event.data as Record<string, unknown> | null;
    if (!message || typeof message !== "object") return;
    // Messages dispatched by this host have `source === win`; UI messages do not
    // in jsdom.
    if (event.source === win) return;
    if (message.jsonrpc !== "2.0") return;
    if (typeof message.id === "number" && typeof message.method !== "string") {
      const pending = pendingHostRequests.get(message.id);
      if (pending) {
        pendingHostRequests.delete(message.id);
        if (message.error) {
          pending.reject(new Error(JSON.stringify(message.error)));
        } else {
          pending.resolve(message.result);
        }
      }
      return;
    }
    const method = message.method;
    if (typeof method !== "string") return;
    const id = message.id;

    if (method === "ui/initialize") {
      respond(id, {
        protocolVersion: "2026-01-26",
        hostCapabilities: {
          openLinks: {},
          serverTools: {},
          serverResources: {},
          logging: {},
          viewState: { maxBytes: 65536 },
        },
        hostInfo: { name: "jsdom-host", version: "0.1.0" },
        hostContext: {
          theme: "light",
          displayMode: "inline",
          availableDisplayModes: ["inline", "fullscreen"],
          containerDimensions: { width: 960, height: 900 },
          locale: "en-US",
          platform: "web",
        },
      });
      return;
    }
    if (method === "ui/notifications/initialized") {
      if (toolResultSent) return;
      toolResultSent = true;
      setTimeout(() => {
        sendToUi({
          jsonrpc: "2.0",
          method: "ui/notifications/tool-input",
          params: { arguments: { templateId: "success-check" } },
        });
        sendToUi({
          jsonrpc: "2.0",
          method: "ui/notifications/tool-result",
          params: created,
        });
      }, 10);
      return;
    }
    if (method === "tools/call") {
      const params = (message.params ?? {}) as {
        name?: unknown;
        arguments?: unknown;
      };
      if (typeof params.name !== "string") return;
      const args = {
        ...((params.arguments as Record<string, unknown> | undefined) ?? {}),
      };
      hostLog.toolCalls.push({ name: params.name, arguments: args });
      if (params.name === "wait_motion_events") {
        // Keep the protocol test fast: the UI asks for a 20s long poll.
        args.timeoutMs = Math.min(Number(args.timeoutMs ?? 20000), 150);
      }
      client
        .callTool({ name: params.name, arguments: args })
        .then((result) => respond(id, result))
        .catch((error) => respondError(id, -32000, String(error)));
      return;
    }
    if (method === "ui/update-model-context") {
      hostLog.contextUpdates.push(message.params);
      respond(id, {});
      return;
    }
    if (method === "ui/message") {
      hostLog.messages.push(message.params);
      respond(id, {});
      return;
    }
    if (method === "ui/request-display-mode") {
      hostLog.displayModes.push(message.params);
      const params = message.params as { mode?: unknown };
      respond(id, { mode: params.mode });
      return;
    }
    if (method === "ui/set-view-state") {
      hostLog.viewStates.push(message.params);
      respond(id, {});
      return;
    }
    if (method === "ui/open-link" || method === "ping") {
      respond(id, {});
      return;
    }
    if (method.startsWith("notifications/") || method.startsWith("ui/notifications/")) {
      return;
    }
  });

  const sendHostRequest = (method: string, params: Record<string, unknown>): Promise<unknown> => {
    const id = nextHostRequestId++;
    return new Promise<unknown>((resolve, reject) => {
      pendingHostRequests.set(id, { resolve, reject });
      sendToUi({ jsonrpc: "2.0", id, method, params });
    });
  };

  return {
    win,
    document: doc,
    bundle,
    hostLog,
    consoleErrors,
    sendHostRequest,
  };
}

function waitFor(
  predicate: () => unknown,
  label: string,
  timeoutMs = 15000,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (predicate()) {
        resolve();
        return;
      }
      if (Date.now() - started > timeoutMs) {
        reject(new Error(`Timed out waiting for ${label}`));
        return;
      }
      setTimeout(tick, 30);
    };
    tick();
  });
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

describeUi("built preview UI protocol", () => {
  it(
    "syncs live updates, protects revisions, exports, and tears down",
    async () => {
      const base = mkdtempSync(path.join(os.tmpdir(), "lottie-ui-test-"));
      const store = new MotionStore({ dataDir: path.join(base, "data") });
      const outputDir = path.join(base, "exports");
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const server = createStudioServer({
        store,
        outputDir,
        loadUiHtml: async () => readFileSync(uiPath, "utf8"),
      });
      await server.connect(serverTransport);
      const client = new Client({ name: "ui-test", version: "1.0.0" });
      await client.connect(clientTransport);

      let harness: ReturnType<typeof createHostHarness> | undefined;
      try {
        const created = await client.callTool({
          name: "create_motion",
          arguments: { templateId: "success-check" },
        });
        const motionId = String(
          (created.structuredContent as { motionId?: unknown } | undefined)?.motionId,
        );
        expect(motionId).toMatch(/^mot_[a-z0-9]{8}$/);

        harness = createHostHarness(client, created);
        const { win, document: doc, bundle, hostLog, consoleErrors } = harness;

        win.eval(bundle);

        await waitFor(
          () => doc.getElementById("motion-name")?.textContent === "Success Check",
          "initial motion name",
        );
        await waitFor(() => doc.querySelector("#lottie svg"), "initial lottie svg");
        await waitFor(
          () => doc.getElementById("revision")?.textContent === "rev 1",
          "revision 1",
        );
        expect(hostLog.toolCalls.some((call) => call.name === "get_motion")).toBe(true);
        await waitFor(
          () =>
            hostLog.viewStates.some((state) => {
              const params = state as { state?: { motionId?: unknown } };
              return params.state?.motionId === motionId;
            }),
          "view-state persistence",
        );

        // A normal UI edit goes through update_motion with expectedRevision.
        const duration = doc.getElementById("duration") as HTMLInputElement;
        duration.value = "1.8";
        duration.dispatchEvent(new win.Event("input", { bubbles: true }));
        const primary = doc.getElementById("color-primary") as HTMLInputElement;
        primary.value = "#e11d48";
        primary.dispatchEvent(new win.Event("input", { bubbles: true }));
        expect(doc.getElementById("dirty-badge")?.hidden).toBe(false);
        (doc.getElementById("apply-btn") as HTMLButtonElement).click();
        await waitFor(
          () => doc.getElementById("revision")?.textContent === "rev 2",
          "revision 2 after UI apply",
        );
        await waitFor(() => hostLog.contextUpdates.length === 1, "model context update");
        const updateCall = hostLog.toolCalls.find((call) => call.name === "update_motion");
        expect(updateCall?.arguments?.expectedRevision).toBe(1);
        expect(JSON.stringify(hostLog.contextUpdates[0])).toContain("#e11d48");
        expect(JSON.stringify(hostLog.contextUpdates[0])).toContain("1.8");

        // A model-side update should refresh the clean open preview live.
        await client.callTool({
          name: "update_motion",
          arguments: {
            motionId,
            changes: { durationSec: 1.6, colors: { accent: "#22c55e" } },
          },
        });
        await waitFor(
          () => doc.getElementById("revision")?.textContent === "rev 3",
          "live refresh to revision 3",
        );
        await waitFor(
          () =>
            [...doc.querySelectorAll("#quality-chips .chip")].some((chip) =>
              (chip.textContent ?? "").includes("1.6s"),
            ),
          "live refreshed duration chip",
        );
        expect(hostLog.toolCalls.some((call) => call.name === "wait_motion_events")).toBe(true);

        // With unsaved edits, a model update must not overwrite the draft.
        duration.value = "3";
        duration.dispatchEvent(new win.Event("input", { bubbles: true }));
        await client.callTool({
          name: "update_motion",
          arguments: { motionId, changes: { durationSec: 2.2 } },
        });
        await waitFor(
          () =>
            !doc.getElementById("update-banner")?.hidden &&
            (doc.getElementById("update-banner-text")?.textContent ?? "").includes("rev 4"),
          "agent update banner",
        );
        expect(duration.value).toBe("3");

        // Applying the stale draft must conflict instead of overwriting rev 4.
        (doc.getElementById("apply-btn") as HTMLButtonElement).click();
        await waitFor(
          () =>
            (doc.getElementById("update-banner-text")?.textContent ?? "").includes(
              "changed on the server",
            ),
          "conflict banner",
        );
        expect(doc.getElementById("revision")?.textContent).toBe("rev 3");
        expect(hostLog.contextUpdates).toHaveLength(1);
        expect(duration.value).toBe("3");

        // Reload picks up the latest revision and drops the stale draft.
        (doc.getElementById("reload-btn") as HTMLButtonElement).click();
        await waitFor(
          () => doc.getElementById("revision")?.textContent === "rev 4",
          "reload to revision 4",
        );
        await waitFor(
          () => doc.getElementById("update-banner")?.hidden === true,
          "banner hidden after reload",
        );
        expect(duration.value).toBe("2.2");
        expect(doc.getElementById("dirty-badge")?.hidden).toBe(true);

        // Export writes real files and produces a React component.
        (doc.getElementById("export-btn") as HTMLButtonElement).click();
        await waitFor(() => !doc.getElementById("export-result")?.hidden, "export result");
        const files = [...doc.querySelectorAll("#export-files li")].map(
          (node) => node.textContent ?? "",
        );
        expect(files.length).toBe(2);
        expect(files.every((file) => existsSync(file))).toBe(true);
        const code = doc.getElementById("code-block")?.textContent ?? "";
        expect(code).toContain("export function SuccessCheck");
        expect(code).toContain("prefers-reduced-motion");

        // The handoff message is delivered through ui/message.
        (doc.getElementById("insert-btn") as HTMLButtonElement).click();
        await waitFor(() => hostLog.messages.length === 1, "ui/message");
        expect(JSON.stringify(hostLog.messages[0])).toContain(motionId);

        // Template switching still goes through the normal apply flow.
        const templateSelect = doc.getElementById("template-select") as HTMLSelectElement;
        templateSelect.value = "loading-spinner";
        templateSelect.dispatchEvent(new win.Event("change", { bubbles: true }));
        (doc.getElementById("apply-btn") as HTMLButtonElement).click();
        await waitFor(
          () => doc.getElementById("motion-name")?.textContent === "Loading Spinner",
          "template switch",
        );
        await waitFor(
          () => doc.getElementById("revision")?.textContent === "rev 5",
          "revision 5 after template switch",
        );

        (doc.getElementById("fullscreen-btn") as HTMLButtonElement).click();
        await waitFor(() => hostLog.displayModes.length === 1, "display mode request");

        // The view answers host-initiated teardown.
        const teardown = await harness.sendHostRequest("ui/resource-teardown", {
          reason: "test finished",
        });
        expect(teardown).toEqual({});
        await sleep(250);

        expect(consoleErrors).toEqual([]);
      } finally {
        harness?.win.close();
        await client.close();
        await server.close();
        rmSync(base, { recursive: true, force: true });
      }
    },
    30000,
  );
});
