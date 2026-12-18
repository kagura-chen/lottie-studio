import { parseSvgPath, transformPath } from "./svg-path.js";
import type { CanvasMapper, LottiePath } from "./types.js";

export const DESIGN_SIZE = 512;
export const DESIGN_CENTER = 256;

/**
 * Maps the fixed 512x512 design space the templates are drawn in onto an
 * arbitrary output canvas. The design box is fit by its shorter side and
 * centered, so square icons render identically at any output resolution.
 */
export function createCanvas(width: number, height: number): CanvasMapper {
  const scale = Math.min(width, height) / DESIGN_SIZE;
  const cx = width / 2;
  const cy = height / 2;
  const offsetX = cx - DESIGN_CENTER * scale;
  const offsetY = cy - DESIGN_CENTER * scale;
  return {
    w: width,
    h: height,
    scale,
    cx,
    cy,
    pt(x: number, y: number): [number, number] {
      return [round(x * scale + offsetX), round(y * scale + offsetY)];
    },
    len(value: number): number {
      return round(value * scale);
    },
    path(d: string): LottiePath {
      return transformPath(parseSvgPath(d), scale, offsetX, offsetY);
    },
  };
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
