import { normalizeHex, isHexColor } from "./colors.js";
import { StudioError } from "./errors.js";
import { isEasingName } from "./easing.js";
import { resolveParams } from "./params.js";
import { getTemplate } from "./templates/index.js";
import type {
  BrandColors,
  CreateMotionInput,
  EasingName,
  MotionChanges,
  MotionContent,
  MotionSize,
  ParamValue,
  PartialBrandColors,
  TemplateDefinition,
} from "./types.js";

export const DEFAULT_FPS = 30;
export const MIN_DURATION_SEC = 0.4;
export const MAX_DURATION_SEC = 6;
export const MIN_SIZE = 64;
export const MAX_SIZE = 1024;

export function validateName(name: string): string {
  const value = name.trim();
  if (value.length < 1 || value.length > 64) {
    throw new StudioError("INVALID_NAME", "Name must be between 1 and 64 characters.");
  }
  if (/[\u0000-\u001f\u007f]/.test(value)) {
    throw new StudioError("INVALID_NAME", "Name must not contain control characters.");
  }
  return value;
}

export function validateDuration(value: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new StudioError("INVALID_DURATION", "durationSec must be a number.");
  }
  if (value < MIN_DURATION_SEC || value > MAX_DURATION_SEC) {
    throw new StudioError(
      "INVALID_DURATION",
      `durationSec must be between ${MIN_DURATION_SEC} and ${MAX_DURATION_SEC} seconds.`,
    );
  }
  return Math.round(value * 100) / 100;
}

export function validateSize(size: MotionSize): MotionSize {
  const { width, height } = size;
  for (const [label, value] of [
    ["width", width],
    ["height", height],
  ] as const) {
    if (!Number.isInteger(value) || value < MIN_SIZE || value > MAX_SIZE) {
      throw new StudioError(
        "INVALID_SIZE",
        `${label} must be an integer between ${MIN_SIZE} and ${MAX_SIZE}.`,
      );
    }
  }
  return { width, height };
}

export function validateBackground(value: string): string {
  if (value === "transparent") return value;
  if (isHexColor(value)) return normalizeHex(value);
  throw new StudioError(
    "INVALID_BACKGROUND",
    `background must be "transparent" or a hex color (#RGB or #RRGGBB).`,
  );
}

function resolveColors(
  template: TemplateDefinition,
  current: BrandColors | undefined,
  provided: PartialBrandColors | undefined,
): BrandColors {
  const base: BrandColors = current ?? template.defaultColors;
  const next: BrandColors = {
    primary: provided?.primary ?? base.primary,
    secondary: provided?.secondary ?? base.secondary,
    accent: provided?.accent ?? base.accent,
  };
  return {
    primary: normalizeHex(next.primary),
    secondary: normalizeHex(next.secondary),
    accent: normalizeHex(next.accent),
  };
}

export function createContent(input: CreateMotionInput): MotionContent {
  const template = getTemplate(input.templateId);
  const colors = resolveColors(template, undefined, input.colors);
  const content: MotionContent = {
    name: validateName(input.name ?? template.name),
    templateId: template.id,
    size: validateSize(input.size ?? { width: 512, height: 512 }),
    durationSec: validateDuration(input.durationSec ?? template.defaultDurationSec),
    fps: DEFAULT_FPS,
    background: validateBackground(input.background ?? "transparent"),
    colors,
    easing: validateEasing(input.easing ?? template.defaultEasing ?? "standard"),
    loop: input.loop ?? template.defaultLoop,
    params: resolveParams(template, input.params),
  };
  return content;
}

function validateEasing(value: EasingName): EasingName {
  if (!isEasingName(value)) {
    throw new StudioError(
      "INVALID_INPUT",
      `easing must be one of: gentle, standard, snappy.`,
    );
  }
  return value;
}

function mergeParams(
  template: TemplateDefinition,
  current: Record<string, ParamValue>,
  provided: Record<string, ParamValue> | undefined,
): Record<string, ParamValue> {
  return resolveParams(template, { ...current, ...(provided ?? {}) });
}

export function updateContent(current: MotionContent, changes: MotionChanges): MotionContent {
  const oldTemplate = getTemplate(current.templateId);
  const templateChanged = changes.templateId !== undefined && changes.templateId !== current.templateId;
  const template = templateChanged ? getTemplate(changes.templateId!) : oldTemplate;

  const name =
    changes.name !== undefined
      ? validateName(changes.name)
      : templateChanged && current.name === oldTemplate.name
        ? template.name
        : current.name;

  const next: MotionContent = {
    name,
    templateId: template.id,
    size: changes.size !== undefined ? validateSize(changes.size) : current.size,
    durationSec:
      changes.durationSec !== undefined ? validateDuration(changes.durationSec) : current.durationSec,
    fps: DEFAULT_FPS,
    background:
      changes.background !== undefined ? validateBackground(changes.background) : current.background,
    colors: resolveColors(template, current.colors, changes.colors),
    easing: changes.easing !== undefined ? validateEasing(changes.easing) : current.easing,
    loop: changes.loop ?? (templateChanged ? template.defaultLoop : current.loop),
    params: templateChanged
      ? resolveParams(template, changes.params)
      : mergeParams(template, current.params, changes.params),
  };

  return next;
}

export function changesAreEmpty(changes: MotionChanges): boolean {
  return Object.values(changes).every((value) => value === undefined);
}
