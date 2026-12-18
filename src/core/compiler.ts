import { createCanvas } from "./canvas.js";
import { rgba } from "./colors.js";
import { StudioError } from "./errors.js";
import { animation, solidLayer } from "./lottie/builder.js";
import { resolveParams } from "./params.js";
import { computeQuality } from "./quality.js";
import { getTemplate } from "./templates/index.js";
import type {
  BuildContext,
  CompileResult,
  LottieLayer,
  MotionContent,
} from "./types.js";

/**
 * Compile a resolved motion content document into a Lottie animation plus a
 * quality report. The Lottie JSON never needs to be shown to the model.
 */
export function compileContent(content: MotionContent): CompileResult {
  if (!Number.isFinite(content.durationSec) || content.durationSec <= 0) {
    throw new StudioError("INVALID_DURATION", "durationSec must be a positive number.");
  }
  if (!Number.isInteger(content.fps) || content.fps <= 0) {
    throw new StudioError("INVALID_INPUT", "fps must be a positive integer.");
  }
  const template = getTemplate(content.templateId);
  const params = resolveParams(template, content.params);
  const frames = Math.max(1, Math.round(content.durationSec * content.fps));
  const canvas = createCanvas(content.size.width, content.size.height);
  const ctx: BuildContext = {
    width: content.size.width,
    height: content.size.height,
    frames,
    fps: content.fps,
    colors: {
      primary: rgba(content.colors.primary),
      secondary: rgba(content.colors.secondary),
      accent: rgba(content.colors.accent),
    },
    colorsHex: {
      primary: content.colors.primary,
      secondary: content.colors.secondary,
      accent: content.colors.accent,
    },
    ease: content.easing,
    params,
    canvas,
  };
  const scene = template.build(ctx);
  const layers: LottieLayer[] = scene.layers.map((layer) => ({ ...layer }));
  let maxIndex = 0;
  for (const layer of layers) {
    if (typeof layer.ind === "number" && layer.ind > maxIndex) {
      maxIndex = layer.ind;
    }
  }
  if (content.background !== "transparent") {
    layers.push(
      solidLayer({
        name: "Background",
        index: maxIndex + 1,
        width: content.size.width,
        height: content.size.height,
        color: content.background,
        outFrame: frames,
      }),
    );
  }
  const lottie = animation({
    name: content.name,
    width: content.size.width,
    height: content.size.height,
    fps: content.fps,
    frames,
    layers,
  });
  const quality = computeQuality({ content, lottie, template });
  return { lottie, quality };
}
