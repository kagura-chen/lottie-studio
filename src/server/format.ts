import { TEMPLATES, getTemplate } from "../core/index.js";
import type { ParamDef, ParamValue } from "../core/index.js";
import type { ExportResult } from "./exporter.js";
import type { StoredMotion } from "./store.js";

export interface MotionSummary {
  motionId: string;
  name: string;
  templateId: string;
  templateName: string;
  revision: number;
  durationSec: number;
  fps: number;
  frames: number;
  size: { width: number; height: number };
  background: string;
  colors: { primary: string; secondary: string; accent: string };
  easing: string;
  loop: boolean;
  params: Record<string, ParamValue>;
  quality: {
    sizeBytes: number;
    sizeKb: number;
    layerCount: number;
    shapeCount: number;
    reducedMotionFrame: number;
    warnings: Array<{ code: string; message: string; severity: string }>;
  };
  createdAt: string;
  updatedAt: string;
}

export function summarize(stored: StoredMotion): MotionSummary {
  const { spec, quality } = stored;
  return {
    motionId: spec.id,
    name: spec.name,
    templateId: spec.templateId,
    templateName: getTemplate(spec.templateId).name,
    revision: spec.revision,
    durationSec: spec.durationSec,
    fps: spec.fps,
    frames: quality.frames,
    size: { ...spec.size },
    background: spec.background,
    colors: { ...spec.colors },
    easing: spec.easing,
    loop: spec.loop,
    params: { ...spec.params },
    quality: {
      sizeBytes: quality.sizeBytes,
      sizeKb: quality.sizeKb,
      layerCount: quality.layerCount,
      shapeCount: quality.shapeCount,
      reducedMotionFrame: quality.reducedMotionFrame,
      warnings: quality.warnings.map((warning) => ({ ...warning })),
    },
    createdAt: spec.createdAt,
    updatedAt: spec.updatedAt,
  };
}

function paramsInline(params: Record<string, ParamValue>): string {
  const entries = Object.entries(params);
  if (entries.length === 0) return "(none)";
  return entries.map(([key, value]) => `${key}=${String(value)}`).join(", ");
}

export function summaryText(stored: StoredMotion): string {
  const summary = summarize(stored);
  const warnings =
    summary.quality.warnings.length > 0
      ? summary.quality.warnings.map((warning) => `${warning.code}: ${warning.message}`).join(" | ")
      : "none";
  return [
    `"${summary.name}" — motionId ${summary.motionId} (template ${summary.templateId}, revision ${summary.revision})`,
    `Duration ${summary.durationSec}s @${summary.fps}fps (${summary.frames} frames) · ${summary.size.width}x${summary.size.height} · background ${summary.background} · loop ${summary.loop ? "on" : "off"} · easing ${summary.easing}`,
    `Colors: primary ${summary.colors.primary} · secondary ${summary.colors.secondary} · accent ${summary.colors.accent}`,
    `Params: ${paramsInline(summary.params)}`,
    `Quality: ${summary.quality.sizeKb} KB · ${summary.quality.layerCount} layers · ${summary.quality.shapeCount} shapes · warnings: ${warnings}`,
  ].join("\n");
}

export interface TemplateListPayload {
  templates: Array<{
    id: string;
    name: string;
    tagline: string;
    useWhen: string;
    keywords: string[];
    defaultDurationSec: number;
    defaultLoop: boolean;
    defaultEasing: string;
    defaultColors: { primary: string; secondary: string; accent: string };
    params: Array<{ key: string } & ParamDef>;
  }>;
}

export function templateListPayload(): TemplateListPayload {
  return {
    templates: TEMPLATES.map((template) => ({
      id: template.id,
      name: template.name,
      tagline: template.tagline,
      useWhen: template.useWhen,
      keywords: [...template.keywords],
      defaultDurationSec: template.defaultDurationSec,
      defaultLoop: template.defaultLoop,
      defaultEasing: template.defaultEasing ?? "standard",
      defaultColors: { ...template.defaultColors },
      params: Object.entries(template.params).map(([key, def]) => ({ key, ...def })),
    })),
  };
}

function paramDescription(key: string, def: ParamDef): string {
  const parts: string[] = [def.type, `default ${String(def.default)}`];
  if (def.type === "number") {
    if (def.min !== undefined || def.max !== undefined) {
      parts.push(`range ${def.min ?? "-∞"}..${def.max ?? "∞"}`);
    }
    if (def.step !== undefined) parts.push(`step ${def.step}`);
  }
  if (def.type === "enum") {
    parts.push(`options ${def.options.join("|")}`);
  }
  const description = def.description ? ` — ${def.description}` : "";
  return `${key} (${parts.join(", ")})${description}`;
}

export function templateListText(): string {
  const lines: string[] = [
    "Curated templates. Call create_motion with one of these templateIds; parameters are optional and default as shown.",
  ];
  for (const template of TEMPLATES) {
    lines.push("");
    lines.push(
      `- ${template.id} "${template.name}": ${template.tagline} Use when: ${template.useWhen}`,
    );
    lines.push(
      `  defaults: durationSec=${template.defaultDurationSec}, loop=${template.defaultLoop}, easing=${template.defaultEasing ?? "standard"}, colors primary=${template.defaultColors.primary} secondary=${template.defaultColors.secondary} accent=${template.defaultColors.accent}`,
    );
    const params = Object.entries(template.params);
    if (params.length > 0) {
      lines.push(`  params: ${params.map(([key, def]) => paramDescription(key, def)).join("; ")}`);
    }
  }
  return lines.join("\n");
}

export function exportResultText(result: ExportResult): string {
  const fileList = result.files
    .map((file) => `${file.path} (${file.bytes} bytes)`)
    .join(", ");
  const codeNote =
    result.format === "react"
      ? ` React component ${result.componentName} written. Import it from the .tsx file and wire it into the user's UI.`
      : "";
  return `Exported motion ${result.motionId} to ${fileList}.${codeNote}`;
}
