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
2. Call create_motion with a templateId, the user's brand colors, and any template params. Only create_motion and open_motion show the interactive preview; do not recreate the animation as SVG/CSS or paste Lottie JSON unless the user asks.
3. Iterate with update_motion using semantic changes based on the user's feedback. update_motion does not open another preview; an open preview updates live. Users may also tune the preview directly; those changes are synced to you as model context. If the user may have edited the motion in the preview, call get_motion_summary first and pass its revision as expectedRevision to avoid overwriting newer edits.
4. To resume an earlier motion, call list_motions to find its motionId, then open_motion. Reuse the same motionId across turns instead of creating a new motion for tweaks.
5. When the user approves, call export_motion to write the Lottie JSON and a React component into their workspace, then help them wire it into their project.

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
    expectedRevision: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe(
        "Current revision from get_motion_summary. Provide this when you want the update to fail instead of overwriting a newer revision.",
      ),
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

const listInput = z
  .object({
    limit: z
      .number()
      .int()
      .min(1)
      .max(50)
      .optional()
      .describe("Maximum number of motions to return, most recently updated first. Default 20."),
  })
  .strict();

const waitInput = z
  .object({
    motionId: z.string().min(1),
    afterRevision: z
      .number()
      .int()
      .min(0)
      .describe("The revision the preview already has."),
    timeoutMs: z
      .number()
      .int()
      .min(100)
      .max(30000)
      .optional()
      .describe("How long to wait for a change, in milliseconds. Default 20000."),
  })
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

function fail(message: string, code = "INTERNAL_ERROR", details?: Record<string, unknown>) {
  return {
    content: [
      {
        type: "text" as const,
        text: code === "INTERNAL_ERROR" ? message : `${code}: ${message}`,
      },
    ],
    structuredContent: {
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
    },
    isError: true,
  };
}

async function guard<T>(run: () => T | Promise<T>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof StudioError) {
      return fail(error.message, error.code, error.details);
    }
    return fail(`Unexpected error: ${error instanceof Error ? error.message : String(error)}`);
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
        "Read the current spec, template params, revision and quality notes for a motion as a compact summary (no Lottie JSON). Use this before editing a motion created in an earlier turn, and pass its revision as expectedRevision to update_motion.",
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
        "Change a motion with semantic fields (template, brand colors, duration, size, background, easing, loop, template params). Does not open another preview; an open preview updates live. Pass expectedRevision to fail instead of overwriting a newer revision. Never accepts raw Lottie JSON.",
      inputSchema: updateInput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { visibility: ["model", "app"] } },
    },
    async (args) =>
      guard(() => {
        const stored = store.update(args.motionId, args.changes, args.expectedRevision);
        return ok(
          `Updated motion.\n${summaryText(stored)}\n\nAn open preview will refresh live.`,
          { ...summarize(stored) },
        );
      }),
  );

  registerAppTool(
    server,
    "list_motions",
    {
      title: "List motions",
      description:
        "List saved motions (most recently updated first) so an earlier motion can be found and reopened. Returns compact summaries including motionId, name, template and revision.",
      inputSchema: listInput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { visibility: ["model", "app"] } },
    },
    async (args) =>
      guard(() => {
        const all = store.list();
        const limit = args.limit ?? 20;
        const motions = all.slice(0, limit).map(summarize);
        const text =
          motions.length === 0
            ? "No motions are saved yet. Call create_motion to create one."
            : `Showing ${motions.length} of ${all.length} motions (most recently updated first):\n${motions
                .map(
                  (motion) =>
                    `- ${motion.motionId} — ${motion.name} · template ${motion.templateId} · rev ${motion.revision} · updated ${motion.updatedAt}`,
                )
                .join("\n")}\n\nUse open_motion with a motionId to view one.`;
        return ok(text, { total: all.length, motions });
      }),
  );

  registerAppTool(
    server,
    "open_motion",
    {
      title: "Open motion",
      description:
        "Open an existing motion in the interactive preview. Read-only; does not modify the motion. Use list_motions to find a motionId from an earlier session.",
      inputSchema: motionIdInput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { resourceUri: UI_RESOURCE_URI, visibility: ["model", "app"] } },
    },
    async (args) =>
      guard(() => {
        const stored = store.get(args.motionId);
        return ok(
          `Opened motion.\n${summaryText(stored)}\n\nThe interactive preview is now open in the host.`,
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

  registerAppTool(
    server,
    "wait_motion_events",
    {
      title: "Wait for motion changes (app only)",
      description:
        "Internal long-poll tool for the preview UI: waits until a motion has a revision newer than afterRevision, or until timeoutMs elapses.",
      inputSchema: waitInput,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
      _meta: { ui: { visibility: ["app"] } },
    },
    async (args, ctx) =>
      guard(async () => {
        const current = store.get(args.motionId);
        if (current.spec.revision <= args.afterRevision) {
          const timeoutMs = Math.min(Math.max(args.timeoutMs ?? 20000, 100), 30000);
          await store.waitForChange(args.motionId, timeoutMs, ctx.mcpReq.signal);
        }
        const latest = store.get(args.motionId);
        const changed = latest.spec.revision > args.afterRevision;
        return ok(
          `Motion ${latest.spec.id} is at revision ${latest.spec.revision}${changed ? " (changed)" : ""}.`,
          {
            motionId: latest.spec.id,
            revision: latest.spec.revision,
            changed,
          },
        );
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
