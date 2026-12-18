import type { BuildContext } from "../types.js";

export function paramNumber(ctx: BuildContext, key: string): number {
  const value = ctx.params[key];
  if (typeof value !== "number") {
    throw new Error(`Expected numeric parameter "${key}"`);
  }
  return value;
}

export function paramBoolean(ctx: BuildContext, key: string): boolean {
  const value = ctx.params[key];
  if (typeof value !== "boolean") {
    throw new Error(`Expected boolean parameter "${key}"`);
  }
  return value;
}

export function paramString(ctx: BuildContext, key: string): string {
  const value = ctx.params[key];
  if (typeof value !== "string") {
    throw new Error(`Expected string parameter "${key}"`);
  }
  return value;
}

/** Convert an animation fraction (0..1) to a Lottie frame, clamped and rounded. */
export function frameAt(ctx: BuildContext, fraction: number): number {
  const clamped = Math.max(0, Math.min(1, fraction));
  return Math.round(clamped * ctx.frames);
}
