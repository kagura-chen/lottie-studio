import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/client";
import { createStudioServer, UI_RESOURCE_URI } from "../src/server/app.js";
import { MotionStore } from "../src/server/store.js";

type Json = Record<string, unknown>;

interface Harness {
  base: string;
  store: MotionStore;
  outputDir: string;
  client: Client;
  close(): Promise<void>;
}

const openHarnesses: Harness[] = [];

async function openHarness(): Promise<Harness> {
  const base = mkdtempSync(path.join(os.tmpdir(), "lottie-studio-test-"));
  const store = new MotionStore({ dataDir: path.join(base, "data") });
  const outputDir = path.join(base, "exports");
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createStudioServer({
    store,
    outputDir,
    loadUiHtml: async () => "<!doctype html><html><body><div id='ui'>preview</div></body></html>",
  });
  await server.connect(serverTransport);
  const client = new Client({ name: "studio-test", version: "1.0.0" });
  await client.connect(clientTransport);
  const harness: Harness = {
    base,
    store,
    outputDir,
    client,
    async close() {
      await client.close();
      await server.close();
      rmSync(base, { recursive: true, force: true });
    },
  };
  openHarnesses.push(harness);
  return harness;
}

afterEach(async () => {
  while (openHarnesses.length > 0) {
    const harness = openHarnesses.pop()!;
    await harness.close();
  }
});

function structured(result: Awaited<ReturnType<Client["callTool"]>>): Json {
  return (result.structuredContent ?? {}) as Json;
}

function text(result: Awaited<ReturnType<Client["callTool"]>>): string {
  const blocks = result.content as Array<{ type: string; text?: string }>;
  return blocks
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");
}

describe("Lottie Studio MCP server", () => {
  it("lists nine tools with the expected UI metadata", async () => {
    const harness = await openHarness();
    const { tools } = await harness.client.listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    expect([...byName.keys()].sort()).toEqual([
      "create_motion",
      "export_motion",
      "get_motion",
      "get_motion_summary",
      "list_motion_templates",
      "list_motions",
      "open_motion",
      "update_motion",
      "wait_motion_events",
    ]);

    const create = byName.get("create_motion") as unknown as {
      _meta?: { ui?: { resourceUri?: string; visibility?: string[] } };
    };
    expect(create._meta?.ui?.resourceUri).toBe(UI_RESOURCE_URI);
    expect(create._meta?.ui?.visibility).toEqual(["model", "app"]);

    const update = byName.get("update_motion") as unknown as {
      _meta?: { ui?: { resourceUri?: string; visibility?: string[] } };
    };
    expect(update._meta?.ui?.resourceUri).toBeUndefined();
    expect(update._meta?.ui?.visibility).toEqual(["model", "app"]);

    const open = byName.get("open_motion") as unknown as {
      _meta?: { ui?: { resourceUri?: string; visibility?: string[] } };
    };
    expect(open._meta?.ui?.resourceUri).toBe(UI_RESOURCE_URI);
    expect(open._meta?.ui?.visibility).toEqual(["model", "app"]);

    const get = byName.get("get_motion") as unknown as {
      _meta?: { ui?: { visibility?: string[]; resourceUri?: string } };
    };
    expect(get._meta?.ui?.visibility).toEqual(["app"]);
    expect(get._meta?.ui?.resourceUri).toBeUndefined();

    const templates = byName.get("list_motion_templates") as unknown as {
      _meta?: { ui?: { visibility?: string[]; resourceUri?: string } };
    };
    expect(templates._meta?.ui?.visibility).toEqual(["model", "app"]);
    expect(templates._meta?.ui?.resourceUri).toBeUndefined();

    const wait = byName.get("wait_motion_events") as unknown as {
      _meta?: { ui?: { visibility?: string[]; resourceUri?: string } };
    };
    expect(wait._meta?.ui?.visibility).toEqual(["app"]);
    expect(wait._meta?.ui?.resourceUri).toBeUndefined();

    const list = byName.get("list_motions") as unknown as {
      _meta?: { ui?: { visibility?: string[]; resourceUri?: string } };
    };
    expect(list._meta?.ui?.visibility).toEqual(["model", "app"]);
    expect(list._meta?.ui?.resourceUri).toBeUndefined();
  });

  it("serves the interactive UI resource and lists it", async () => {
    const harness = await openHarness();
    const { resources } = await harness.client.listResources();
    const resource = resources.find((entry) => entry.uri === UI_RESOURCE_URI);
    expect(resource).toBeTruthy();
    expect(resource?.mimeType).toBe("text/html;profile=mcp-app");

    const read = await harness.client.readResource({ uri: UI_RESOURCE_URI });
    const content = read.contents[0] as { mimeType?: string; text?: string; _meta?: unknown };
    expect(content.mimeType).toBe("text/html;profile=mcp-app");
    expect(content.text).toContain("preview");
    expect(content._meta).toBeTruthy();
  });

  it("lists templates with params and defaults", async () => {
    const harness = await openHarness();
    const result = await harness.client.callTool({ name: "list_motion_templates", arguments: {} });
    expect(result.isError).not.toBe(true);
    const payload = structured(result) as {
      templates: Array<{
        id: string;
        params: Array<{ key: string; type: string; default: unknown }>;
      }>;
    };
    expect(payload.templates.map((template) => template.id)).toContain("success-check");
    const success = payload.templates.find((template) => template.id === "success-check")!;
    expect(success.params.some((param) => param.key === "showRing" && param.type === "boolean")).toBe(true);
    expect(text(result)).toContain("success-check");
  });

  it("creates a motion and returns a compact summary rather than the Lottie JSON", async () => {
    const harness = await openHarness();
    const result = await harness.client.callTool({
      name: "create_motion",
      arguments: {
        templateId: "success-check",
        colors: { primary: "#123456" },
        params: { pop: false },
        name: "Saved!",
      },
    });
    expect(result.isError).not.toBe(true);
    const summary = structured(result);
    expect(typeof summary.motionId).toBe("string");
    expect(String(summary.motionId)).toMatch(/^mot_[a-z0-9]{8}$/);
    expect(summary.revision).toBe(1);
    expect(summary.name).toBe("Saved!");
    expect(summary.colors).toMatchObject({ primary: "#123456" });
    expect(summary.params).toMatchObject({ pop: false, showRing: true });
    expect(summary.lottie).toBeUndefined();
    expect(JSON.stringify(summary)).not.toContain('"layers"');
    expect(text(result)).toContain("motionId");
    expect(text(result)).not.toContain('"layers"');
  });

  it("returns the full Lottie document only through the app-only tool", async () => {
    const harness = await openHarness();
    const created = structured(
      await harness.client.callTool({
        name: "create_motion",
        arguments: { templateId: "loading-spinner" },
      }),
    );
    const motionId = String(created.motionId);
    const fetched = await harness.client.callTool({ name: "get_motion", arguments: { motionId } });
    expect(fetched.isError).not.toBe(true);
    const payload = structured(fetched) as {
      motion: {
        spec: { id: string };
        lottie: { layers: unknown[]; v: string };
        quality: { warnings: unknown[] };
      };
    };
    expect(payload.motion.spec.id).toBe(motionId);
    expect(payload.motion.lottie.v).toBe("5.12.2");
    expect(payload.motion.lottie.layers.length).toBeGreaterThan(0);
    // The model-facing content block is only a short note.
    expect(text(fetched).length).toBeLessThan(200);
  });

  it("updates with semantic changes and increments the revision", async () => {
    const harness = await openHarness();
    const created = structured(
      await harness.client.callTool({
        name: "create_motion",
        arguments: { templateId: "success-check" },
      }),
    );
    const motionId = String(created.motionId);

    const updated = structured(
      await harness.client.callTool({
        name: "update_motion",
        arguments: {
          motionId,
          changes: {
            colors: { primary: "#ff0066" },
            durationSec: 2,
            loop: true,
            params: { strokeWidth: 24 },
          },
        },
      }),
    );
    expect(updated.revision).toBe(2);
    expect(updated.durationSec).toBe(2);
    expect(updated.loop).toBe(true);
    expect(updated.colors).toMatchObject({ primary: "#ff0066", secondary: "#ffffff" });
    expect(updated.params).toMatchObject({ strokeWidth: 24, showRing: true, pop: true });

    const summary = await harness.client.callTool({
      name: "get_motion_summary",
      arguments: { motionId },
    });
    expect(summary.isError).not.toBe(true);
    expect(structured(summary).revision).toBe(2);

    const fetched = structured(
      await harness.client.callTool({ name: "get_motion", arguments: { motionId } }),
    ) as { motion: { lottie: { w: number }; spec: { durationSec: number } } };
    expect(fetched.motion.spec.durationSec).toBe(2);
    expect(fetched.motion.lottie.w).toBe(512);
  });

  it("guards updates with expectedRevision and returns a structured conflict", async () => {
    const harness = await openHarness();
    const created = structured(
      await harness.client.callTool({
        name: "create_motion",
        arguments: { templateId: "success-check" },
      }),
    );
    const motionId = String(created.motionId);

    const first = await harness.client.callTool({
      name: "update_motion",
      arguments: {
        motionId,
        expectedRevision: 1,
        changes: { durationSec: 1.7 },
      },
    });
    expect(first.isError).not.toBe(true);
    expect(structured(first).revision).toBe(2);

    const stale = await harness.client.callTool({
      name: "update_motion",
      arguments: {
        motionId,
        expectedRevision: 1,
        changes: { colors: { primary: "#000000" } },
      },
    });
    expect(stale.isError).toBe(true);
    const error = structured(stale) as {
      error?: { code?: string; details?: { currentRevision?: number } };
    };
    expect(error.error?.code).toBe("REVISION_CONFLICT");
    expect(error.error?.details?.currentRevision).toBe(2);
    expect(text(stale)).toContain("REVISION_CONFLICT");

    // The rejected update did not change the stored motion.
    const current = structured(
      await harness.client.callTool({ name: "get_motion_summary", arguments: { motionId } }),
    );
    expect(current.revision).toBe(2);
    expect(current.durationSec).toBe(1.7);
    expect(current.colors).toMatchObject({ primary: "#10b981" });
  });

  it("lists saved motions and reopens one", async () => {
    const harness = await openHarness();
    const first = structured(
      await harness.client.callTool({
        name: "create_motion",
        arguments: { templateId: "success-check", name: "First" },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = structured(
      await harness.client.callTool({
        name: "create_motion",
        arguments: { templateId: "like-heart", name: "Second" },
      }),
    );

    const listed = await harness.client.callTool({ name: "list_motions", arguments: { limit: 1 } });
    expect(listed.isError).not.toBe(true);
    const payload = structured(listed) as {
      total: number;
      motions: Array<{ motionId: string }>;
    };
    expect(payload.total).toBe(2);
    expect(payload.motions).toHaveLength(1);
    expect(payload.motions[0]?.motionId).toBe(second.motionId);
    expect(text(listed)).toContain(String(second.motionId));

    const opened = await harness.client.callTool({
      name: "open_motion",
      arguments: { motionId: first.motionId },
    });
    expect(opened.isError).not.toBe(true);
    expect(structured(opened).motionId).toBe(first.motionId);
    expect(structured(opened).preview).toEqual({ resourceUri: UI_RESOURCE_URI });
  });

  it("waits for a newer revision and times out without a change", async () => {
    const harness = await openHarness();
    const created = structured(
      await harness.client.callTool({
        name: "create_motion",
        arguments: { templateId: "success-check" },
      }),
    );
    const motionId = String(created.motionId);

    const timeout = await harness.client.callTool({
      name: "wait_motion_events",
      arguments: { motionId, afterRevision: 1, timeoutMs: 150 },
    });
    expect(timeout.isError).not.toBe(true);
    expect(structured(timeout)).toMatchObject({ revision: 1, changed: false });

    const waiting = harness.client.callTool({
      name: "wait_motion_events",
      arguments: { motionId, afterRevision: 1, timeoutMs: 2000 },
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    await harness.client.callTool({
      name: "update_motion",
      arguments: { motionId, changes: { durationSec: 1.9 } },
    });
    const woken = await waiting;
    expect(woken.isError).not.toBe(true);
    expect(structured(woken)).toMatchObject({ revision: 2, changed: true });

    const late = await harness.client.callTool({
      name: "wait_motion_events",
      arguments: { motionId, afterRevision: 0, timeoutMs: 150 },
    });
    expect(structured(late)).toMatchObject({ revision: 2, changed: true });
  });

  it("returns actionable errors for bad params, empty changes and unknown motions", async () => {
    const harness = await openHarness();
    const badParam = await harness.client.callTool({
      name: "create_motion",
      arguments: { templateId: "success-check", params: { wat: 1 } },
    });
    expect(badParam.isError).toBe(true);
    expect(text(badParam)).toContain("showRing, pop, strokeWidth, ringWidth");
    expect((structured(badParam) as { error?: { code?: string } }).error?.code).toBe(
      "UNKNOWN_PARAM",
    );

    const created = structured(
      await harness.client.callTool({
        name: "create_motion",
        arguments: { templateId: "like-heart" },
      }),
    );
    const motionId = String(created.motionId);
    const empty = await harness.client.callTool({
      name: "update_motion",
      arguments: { motionId, changes: {} },
    });
    expect(empty.isError).toBe(true);
    expect(text(empty)).toContain("INVALID_REQUEST");

    const unknown = await harness.client.callTool({
      name: "get_motion_summary",
      arguments: { motionId: "mot_deadbeef" },
    });
    expect(unknown.isError).toBe(true);
    expect(text(unknown)).toContain("UNKNOWN_MOTION");
  });

  it("exports Lottie JSON and a typed React component into the output directory", async () => {
    const harness = await openHarness();
    const created = structured(
      await harness.client.callTool({
        name: "create_motion",
        arguments: { templateId: "success-check", name: "Success Check" },
      }),
    );
    const motionId = String(created.motionId);
    const result = await harness.client.callTool({
      name: "export_motion",
      arguments: { motionId, format: "react", subdir: "brand" },
    });
    expect(result.isError).not.toBe(true);
    const payload = structured(result) as {
      files: Array<{ path: string; relativePath: string; bytes: number }>;
      code?: { fileName: string; language: string; content: string };
      componentName: string;
    };
    expect(payload.files.length).toBe(2);
    expect(payload.componentName).toBe("SuccessCheck");
    for (const file of payload.files) {
      expect(existsSync(file.path)).toBe(true);
      expect(file.path.startsWith(harness.outputDir)).toBe(true);
    }
    const jsonFile = payload.files.find((file) => file.path.endsWith(".json"))!;
    const tsxFile = payload.files.find((file) => file.path.endsWith(".tsx"))!;
    expect(JSON.parse(readFileSync(jsonFile.path, "utf8"))).toMatchObject({ v: "5.12.2", w: 512 });
    const tsx = readFileSync(tsxFile.path, "utf8");
    expect(tsx).toContain("export function SuccessCheck");
    expect(tsx).toContain("prefers-reduced-motion");
    expect(tsx).toContain('from "./success-check.json"');
    expect(payload.code?.content).toBe(tsx);
    expect(payload.code?.language).toBe("tsx");
  });

  it("rejects export path escapes", async () => {
    const harness = await openHarness();
    const created = structured(
      await harness.client.callTool({
        name: "create_motion",
        arguments: { templateId: "success-check" },
      }),
    );
    const motionId = String(created.motionId);
    const result = await harness.client.callTool({
      name: "export_motion",
      arguments: { motionId, subdir: "../escape" },
    });
    expect(result.isError).toBe(true);
    expect(text(result)).toContain("INVALID_REQUEST");
  });

  it("persists motions across store instances", async () => {
    const harness = await openHarness();
    const created = structured(
      await harness.client.callTool({
        name: "create_motion",
        arguments: { templateId: "error-shake", colors: { primary: "#b91c1c" } },
      }),
    );
    const motionId = String(created.motionId);
    const { spec } = harness.store.get(motionId);
    expect(spec.revision).toBe(1);
    const reopened = new MotionStore({ dataDir: harness.store.dataDir });
    expect(reopened.get(motionId).spec.colors.primary).toBe("#b91c1c");
    expect(reopened.get(motionId).lottie.w).toBe(512);
  });
});
