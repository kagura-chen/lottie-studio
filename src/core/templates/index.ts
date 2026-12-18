import { StudioError } from "../errors.js";
import type { TemplateDefinition } from "../types.js";
import { bellNotification } from "./bell-notification.js";
import { errorShake } from "./error-shake.js";
import { fadeSlideIn } from "./fade-slide-in.js";
import { likeHeart } from "./like-heart.js";
import { loadingSpinner } from "./loading-spinner.js";
import { successCheck } from "./success-check.js";

export const TEMPLATES: readonly TemplateDefinition[] = [
  successCheck,
  loadingSpinner,
  bellNotification,
  likeHeart,
  errorShake,
  fadeSlideIn,
];

export const TEMPLATE_IDS = TEMPLATES.map((template) => template.id);

const TEMPLATE_MAP = new Map(TEMPLATES.map((template) => [template.id, template]));

export function getTemplate(id: string): TemplateDefinition {
  const template = TEMPLATE_MAP.get(id);
  if (!template) {
    throw new StudioError(
      "UNKNOWN_TEMPLATE",
      `Unknown template "${id}". Available templates: ${TEMPLATE_IDS.join(", ")}.`,
    );
  }
  return template;
}

export function hasTemplate(id: string): boolean {
  return TEMPLATE_MAP.has(id);
}
