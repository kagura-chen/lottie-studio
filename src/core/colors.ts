import { StudioError } from "./errors.js";
import type { RgbaTuple } from "./types.js";

const HEX_RE = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** Normalize #rgb / #rrggbb (with or without #) to lowercase #rrggbb. */
export function normalizeHex(input: string): string {
  const match = HEX_RE.exec(input.trim());
  if (!match) {
    throw new StudioError("INVALID_COLOR", `"${input}" is not a hex color. Use #RGB or #RRGGBB.`);
  }
  let hex = match[1]!.toLowerCase();
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }
  return `#${hex}`;
}

export function isHexColor(input: string): boolean {
  return HEX_RE.test(input.trim());
}

function channel(hex: string, offset: number): number {
  return parseInt(hex.slice(offset, offset + 2), 16);
}

export function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHex(hex);
  return [channel(normalized, 1), channel(normalized, 3), channel(normalized, 5)];
}

/** Lottie color arrays use 0..1 channels and a separate alpha channel. */
export function rgba(hex: string, alpha = 1): RgbaTuple {
  const [r, g, b] = hexToRgb(hex);
  return [round(r / 255), round(g / 255), round(b / 255), round(alpha)];
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function toHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, "0");
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Blend two colors; t=0 returns a, t=1 returns b. */
export function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

export function lighten(hex: string, amount: number): string {
  return mix(hex, "#ffffff", amount);
}

export function darken(hex: string, amount: number): string {
  return mix(hex, "#000000", amount);
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio, 1..21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}
