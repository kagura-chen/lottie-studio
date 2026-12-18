import { BEZIERS } from "../easing.js";
import {
  animated,
  ellipseShape,
  shapeGroup,
  shapeLayer,
  strokeShape,
  trimPathShape,
} from "../lottie/builder.js";
import type { LottieLayer, TemplateDefinition } from "../types.js";
import { paramBoolean, paramNumber } from "./helpers.js";

export const loadingSpinner: TemplateDefinition = {
  id: "loading-spinner",
  name: "Loading Spinner",
  tagline: "A rounded arc that rotates endlessly around a soft track.",
  useWhen: "While uploading, saving, generating, or waiting for data.",
  keywords: ["loading", "spinner", "wait", "progress", "busy"],
  params: {
    thickness: {
      type: "number",
      label: "Thickness",
      default: 18,
      min: 8,
      max: 36,
      step: 2,
      description: "Stroke weight in design pixels (512 box).",
    },
    arc: {
      type: "number",
      label: "Arc length",
      default: 70,
      min: 30,
      max: 90,
      step: 5,
      description: "Percentage of the circle covered by the moving arc.",
    },
    showTrack: {
      type: "boolean",
      label: "Show track",
      default: true,
      description: "Show the faint full circle behind the arc.",
    },
  },
  defaultDurationSec: 1,
  defaultLoop: true,
  defaultColors: { primary: "#6366F1", secondary: "#FFFFFF", accent: "#A5B4FC" },
  defaultEasing: "standard",
  build(ctx) {
    const { canvas, colors, frames } = ctx;
    const thickness = canvas.len(paramNumber(ctx, "thickness"));
    const arc = paramNumber(ctx, "arc");
    const showTrack = paramBoolean(ctx, "showTrack");
    const [cx, cy] = canvas.pt(256, 256);
    const layers: LottieLayer[] = [];
    let index = 1;

    layers.push(
      shapeLayer({
        name: "Arc",
        index: index++,
        outFrame: frames,
        transform: {
          a: [cx, cy],
          p: [cx, cy],
          r: animated(
            [
              { t: 0, s: -90 },
              { t: frames, s: 270 },
            ],
            BEZIERS.linear,
          ),
        },
        shapes: [
          shapeGroup("Arc stroke", [
            ellipseShape("Arc path", {
              size: [canvas.len(280), canvas.len(280)],
              position: [cx, cy],
            }),
            strokeShape("Arc color", colors.primary, thickness, 100, 2, 2),
            trimPathShape("Arc range", 0, arc),
          ]),
        ],
      }),
    );

    if (showTrack) {
      layers.push(
        shapeLayer({
          name: "Track",
          index: index++,
          outFrame: frames,
          transform: { a: [cx, cy], p: [cx, cy] },
          shapes: [
            shapeGroup("Track stroke", [
              ellipseShape("Track path", {
                size: [canvas.len(280), canvas.len(280)],
                position: [cx, cy],
              }),
              strokeShape("Track color", colors.primary, thickness, 16, 2, 2),
            ]),
          ],
        }),
      );
    }

    return { layers };
  },
};
