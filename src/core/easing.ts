import type { EasingName } from "./types.js";

/** CSS-style cubic-bezier control points (x1, y1, x2, y2). */
export interface Bezier {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const EASING_NAMES: readonly EasingName[] = ["gentle", "standard", "snappy"];

/**
 * Three curated curves exposed to users, plus a few internal ones used for
 * specific gestures (pop, spinner rotation).
 */
export const BEZIERS = {
  gentle: { x1: 0.22, y1: 1, x2: 0.36, y2: 1 },
  standard: { x1: 0.4, y1: 0, x2: 0.2, y2: 1 },
  snappy: { x1: 0.2, y1: 0, x2: 0, y2: 1 },
  linear: { x1: 0, y1: 0, x2: 1, y2: 1 },
  easeIn: { x1: 0.4, y1: 0, x2: 1, y2: 1 },
  easeOut: { x1: 0, y1: 0, x2: 0.2, y2: 1 },
  overshoot: { x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 },
  softOvershoot: { x1: 0.3, y1: 1.22, x2: 0.6, y2: 1 },
} satisfies Record<string, Bezier>;

export type BuiltinEasing = keyof typeof BEZIERS;

export function isEasingName(value: unknown): value is EasingName {
  return typeof value === "string" && (EASING_NAMES as readonly string[]).includes(value);
}

export function easingFor(name: EasingName): Bezier {
  return BEZIERS[name];
}
