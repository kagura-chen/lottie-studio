import { McpServer } from "@modelcontextprotocol/server";
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import type { McpUiResourceMeta } from "@modelcontextprotocol/ext-apps";
import { z } from "zod";
import { StudioError, TEMPLATE_IDS } from "../core/index.js";
import { exportMotion } from "./exporter.js";
import { exportResultText, summarize, summaryText, templateListPayload, templateListText } from "./format.js";
import type { MotionStore } from "./store.js";

export const SERVER_NAME = "lottie-studio";
export const SERVER_VERSION = "0.1.0";
export const UI_RESOURCE_URI = "ui://lottie-studio/studio.html";

export interface StudioServerOptions {
  store: MotionStore;
  outputDir: string;
  loadUiHtml: () => Promise<string>;
}

const SERVER_INSTRUCTIONS = `Lottie Studio creates brandable UI micro-motions (Lottie) for web and app interfaces.

Workflow:
1. If you are unsure which template fits, call list_motion_templates first.
2. Call create_motion with a templateId, the user's brand colors, and any template params. The host renders an interactive preview immediately; do not recreate the animation as SVG/CSS or paste Lottie JSON unless the user asks.
3. Iterate with update_motion using semantic changes based on the user's feedback. Users may also tune the preview directly; those changes are synced to you as model context (check get_motion_summary if you need the current values).
4. When the user approves, call export_motion to write the Lottie JSON and a React component into their workspace, then help them wire it into their project.

Keep replies concise. The full Lottie JSON stays on the server and is only available to the preview UI (get_motion is app-only); do not try to pull it into context.`;

const colorInput = z
  .object({
    primary: z
      .string()
      .optional()
      .describe("Brand primary hex color, e.g. #10B981."),
    secondary: z
      .string()
      .optional()
      .describe("Contrast/detail hex color. Defaults to the template's secondary color."),
    accent: z
      .string()
      .optional()
      .describe("Emphasis hex color. Defaults to the template's accent color."),
  })
  .strict()
  .optional();

const sizeInput = z
  .object({
    width: z.number().int().describe("Output width in pixels, 64-1024."),
    height: z.number().int().describe("Output height in pixels, 64-1024."),
  })
  .strict()
  .optional();

const paramsInput = z
  .record(z.string(), z.union([z.number(), z.boolean(), z.string()]))
  .optional()
  .describe(
    "Template-specific parameters. Call list_motion_templates to see the schema for each template; unknown keys are rejected with the valid list.",
  );

const templateIdInput = z
  .enum(TEMPLATE_IDS as [string, ...string[]])
  .describe("One of the curated template ids from list_motion_templates.");

const createInput = z
  .object({
    templateId: templateIdInput,
    name: z.string().optional().describe("Human-friendly name, e.g. 'Saved!' or 'Empty cart'."),
    colors: colorInput,
    durationSec: z
      .number()
      .optional()
      .describe("0.4-6 seconds. Defaults to the template's recommended duration."),
    size: sizeInput.describe("Optional canvas size; defaults to 512x512."),
    background: z
      .string()
      .optional()
      .describe('"transparent" (default) or a hex color.'),
    easing: z
      .enum(["gentle", "standard", "snappy"])
      .optional()
      .describe("Curated motion curve. Defaults to the template's recommendation."),
    loop: z
      .boolean()
      .optional()
      .describe("Loop playback. Defaults to the template's recommendation."),
    params: paramsInput,
  })
  .strict();

const updateInput = z
  .object({
    motionId: z.string().min(1).describe("The motionId returned by create_motion."),
    changes: z
      .object({
        name: z.string().optional(),
        templateId: templateIdInput.optional(),
        colors: colorInput,
        durationSec: z.number().optional(),
        size: sizeInput,
        background: z.string().optional(),
        easing: z.enum(["gentle", "standard", "snappy"]).optional(),
        loop: z.boolean().optional(),
        params: paramsInput,
      })
      .strict()
      .describe(
        "At least one field to change. When templateId changes, params reset to the new template's defaults unless provided, and loop resets unless provided; brand colors, duration, size, background and easing carry over.",
      ),
  })
  .strict();

const motionIdInput = z
  .object({ motionId: z.string().min(1).describe("The motionId returned by create_motion.") })
  .strict();

const exportInput = z
  .object({
    motionId: z.string().min(1),
    format: z
      .enum(["json", "react"])
      .optional()
      .describe("'react' (default) writes the Lottie JSON and a typed React component; 'json' writes only the Lottie JSON."),
    fileName: z
      .string()
      .optional()
      .describe("Optional base file name: 1-40 lowercase letters, digits or hyphens."),
    subdir: z
      .string()
      .optional()
      .describe("Optional relative output subdirectory inside the export directory."),
  })
  .strict();

function ok(text: string, structured: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text }],
    structuredContent: structured,
  };
}

function fail(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true,
  };
}

function errorText(error: unknown): string {
  if (error instanceof StudioError) {
    return `${error.code}: ${error.message}`;
  }
  return `Unexpected error: ${error instanceof Error ? error.message : String(error)}`;
}

async function guard<T>(run: () => T | Promise<T>) {
  try {
    return await run();
  } catch (error) {
    return fail(errorText(error));
  }
}

const RESOURCE_UI_META: McpUiResourceMeta = {
  csp: {
    connectDomains: [],
    resourceDomains: [],
  },
  permissions: {
    clipboardWrite: {},
  },
  prefersBorder: true,
  availableDisplayModes: ["inline", "fullscreen"],
};

export function createStudioServer(options: StudioServerOptions): McpServer {
  const { store, outputDir, loadUiHtml } = options;
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      capabilities: { tools: {}, resources: {} },
      instructions: SERVER_INSTRUCTIONS,
    },
  );

  registerAppTool(
    server,
    "list_motion_templates",
    {
      title: "List motion templates",
      description:
        "List the curated UI micro-motion templates with their parameters, defaults and when to use each. Call this before create_motion when you are unsure which template fits.",
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { ui: { visibility: ["model", "app"] } },
    },
    async () =>
      ok(templateListText(), {
        ...templateListPayload(),
      }),
  );

  registerAppTool(
    server,
    "create_motion",
    {
      title: "Create motion",
      description:
        "Create a branded UI micro-motion from a curated template and show an interactive preview in the host. Matches one template (not a full Lottie editor); use brand colors and semantic params. Returns motionId + compact summary, never the full Lottie JSON.",
      inputSchema: createInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { resourceUri: UI_RESOURCE_URI, visibility: ["model", "app"] } },
    },
    async (args) =>
      guard(() => {
        const stored = store.create(args);
        return ok(
          `Created motion.\n${summaryText(stored)}\n\nThe interactive preview is now open in the host. Iterate with update_motion, or call export_motion when the user approves.`,
          {
            ...summarize(stored),
            preview: { resourceUri: UI_RESOURCE_URI },
          },
        );
      }),
  );

  registerAppTool(
    server,
    "get_motion_summary",
    {
      title: "Get motion summary",
      description:
        "Read the current spec, template params and quality notes for a motion as a compact summary (no Lottie JSON). Use this before editing a motion created in an earlier turn.",
      inputSchema: motionIdInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { ui: { visibility: ["model"] } },
    },
    async (args) =>
      guard(() => {
        const stored = store.get(args.motionId);
        return ok(summaryText(stored), { ...summarize(stored) });
      }),
  );

  registerAppTool(
    server,
    "update_motion",
    {
      title: "Update motion",
      description:
        "Change a motion with semantic fields (template, brand colors, duration, size, background, easing, loop, template params) and refresh the interactive preview in the host. Never accepts raw Lottie JSON.",
      inputSchema: updateInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { resourceUri: UI_RESOURCE_URI, visibility: ["model", "app"] } },
    },
    async (args) =>
      guard(() => {
        const stored = store.update(args.motionId, args.changes);
        return ok(
          `Updated motion.\n${summaryText(stored)}\n\nThe interactive preview is refreshed.`,
          {
            ...summarize(stored),
            preview: { resourceUri: UI_RESOURCE_URI },
          },
        );
      }),
  );

  registerAppTool(
    server,
    "export_motion",
    {
      title: "Export motion",
      description:
        "Write an approved motion into the user's workspace as production Lottie JSON and (format=react, default) a typed React component. Call only when the user is happy with the preview or asks for files/code. Returns absolute file paths and the component source.",
      inputSchema: exportInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { visibility: ["model", "app"] } },
    },
    async (args) =>
      guard(() => {
        const stored = store.get(args.motionId);
        const result = exportMotion(stored, {
          outputDir,
          format: args.format,
          fileName: args.fileName,
          subdir: args.subdir,
        });
        return ok(exportResultText(result), {
          ...result,
          motionName: stored.spec.name,
          motionId: stored.spec.id,
          revision: stored.spec.revision,
        });
      }),
  );

  registerAppTool(
    server,
    "get_motion",
    {
      title: "Get motion for preview (app only)",
      description:
        "Internal tool for the preview UI: returns the resolved spec, full Lottie JSON and quality report for a motion.",
      inputSchema: motionIdInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { ui: { visibility: ["app"] } },
    },
    async (args) =>
      guard(() => {
        const stored = store.get(args.motionId);
        return ok(`Loaded motion ${stored.spec.id} for the preview.`, {
          motion: {
            spec: stored.spec,
            lottie: stored.lottie,
            quality: stored.quality,
          },
        });
      }),
  );

  registerAppResource(
    server,
    "Lottie Studio",
    UI_RESOURCE_URI,
    {
      title: "Lottie Studio",
      description:
        "Interactive preview and light editor for Lottie micro-motions: playback, colors, duration, template params, export.",
      mimeType: RESOURCE_MIME_TYPE,
      _meta: { ui: RESOURCE_UI_META },
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: RESOURCE_MIME_TYPE,
          text: await loadUiHtml(),
          _meta: { ui: RESOURCE_UI_META },
        },
      ],
    }),
  );

  return server;
}
