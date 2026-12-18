import { contrastRatio } from "./colors.js";
import type {
  LottieAnimation,
  LottieLayer,
  MotionContent,
  QualityReport,
  QualityWarning,
  TemplateDefinition,
} from "./types.js";

function countShapes(items: unknown[]): number {
  let count = 0;
  for (const item of items) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (record.ty === "gr" && Array.isArray(record.it)) {
      count += 1 + countShapes(record.it);
    } else if (typeof record.ty === "string") {
      count += 1;
    }
  }
  return count;
}

function countLayerShapes(layer: LottieLayer): number {
  return Array.isArray(layer.shapes) ? countShapes(layer.shapes) : 0;
}

export function computeQuality(options: {
  content: MotionContent;
  lottie: LottieAnimation;
  template: TemplateDefinition;
}): QualityReport {
  const { content, lottie, template } = options;
  const json = JSON.stringify(lottie);
  const sizeBytes = Buffer.byteLength(json, "utf8");
  const frames = Math.max(1, Math.round(content.durationSec * content.fps));
  const layerCount = lottie.layers.length;
  const shapeCount = lottie.layers.reduce((total, layer) => total + countLayerShapes(layer), 0);
  const warnings: QualityWarning[] = [];

  if (sizeBytes > 60_000) {
    warnings.push({
      code: "large-file",
      severity: "warning",
      message: `File is ${(sizeBytes / 1024).toFixed(1)} KB; simplify params or duration to keep it light.`,
    });
  }
  if (content.durationSec > 3) {
    warnings.push({
      code: "long-duration",
      severity: "warning",
      message: "Durations above 3s feel long for UI micro-interactions.",
    });
  }
  if (template.defaultLoop && !content.loop) {
    warnings.push({
      code: "loop-off",
      severity: "info",
      message: "This template is designed to loop; playback will stop after one cycle.",
    });
  }

  for (const [a, b] of template.contrastPairs ?? []) {
    const ratio = contrastRatio(content.colors[a], content.colors[b]);
    if (ratio < 2.5) {
      warnings.push({
        code: "low-contrast",
        severity: "warning",
        message: `Colors ${a} (${content.colors[a]}) and ${b} (${content.colors[b]}) have low contrast (${ratio.toFixed(2)}:1), so the detail may be hard to see.`,
      });
    }
  }

  if (content.background !== "transparent") {
    const ratio = contrastRatio(content.colors.primary, content.background);
    if (ratio < 2.5) {
      warnings.push({
        code: "low-background-contrast",
        severity: "warning",
        message: `Primary color has low contrast against the background (${ratio.toFixed(2)}:1).`,
      });
    }
  }

  return {
    sizeBytes,
    sizeKb: Math.round((sizeBytes / 1024) * 10) / 10,
    durationSec: content.durationSec,
    fps: content.fps,
    frames,
    layerCount,
    shapeCount,
    reducedMotionFrame: Math.max(0, frames - 1),
    warnings,
  };
}
