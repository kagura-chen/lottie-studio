import { BEZIERS } from "../easing.js";
import {
  animated,
  ellipseShape,
  fillShape,
  rectShape,
  shapeGroup,
  shapeLayer,
} from "../lottie/builder.js";
import type { LottieLayer, TemplateDefinition } from "../types.js";
import { frameAt, paramBoolean, paramString } from "./helpers.js";

export const errorShake: TemplateDefinition = {
  id: "error-shake",
  name: "Error Shake",
  tagline: "An alert badge pops in, then shakes with a damped wobble.",
  useWhen: "For invalid input, failed requests, or destructive-action confirmation.",
  keywords: ["error", "warning", "alert", "shake", "invalid", "fail"],
  params: {
    symbol: {
      type: "enum",
      label: "Symbol",
      default: "exclamation",
      options: ["exclamation", "cross"],
      description: "Glyph shown inside the badge.",
    },
    showShake: {
      type: "boolean",
      label: "Shake",
      default: true,
      description: "Shake horizontally after the badge pops in.",
    },
  },
  defaultDurationSec: 1.2,
  defaultLoop: false,
  defaultColors: { primary: "#EF4444", secondary: "#FFFFFF", accent: "#FCA5A5" },
  defaultEasing: "standard",
  contrastPairs: [["primary", "secondary"]],
  build(ctx) {
    const { canvas, colors, frames } = ctx;
    const symbol = paramString(ctx, "symbol");
    const showShake = paramBoolean(ctx, "showShake");
    const [cx, cy] = canvas.pt(256, 256);
    const layers: LottieLayer[] = [];

    const glyphGroups = [];
    if (symbol === "exclamation") {
      glyphGroups.push(
        shapeGroup("Exclamation", [
          rectShape("Bar", {
            size: [canvas.len(28), canvas.len(112)],
            position: canvas.pt(256, 234),
            radius: canvas.len(14),
          }),
          ellipseShape("Dot", {
            size: [canvas.len(30), canvas.len(30)],
            position: canvas.pt(256, 316),
          }),
          fillShape("Glyph color", colors.secondary),
        ]),
      );
    } else {
      for (const rotation of [45, -45]) {
        glyphGroups.push(
          shapeGroup(
            `Cross ${rotation > 0 ? "A" : "B"}`,
            [
              rectShape("Bar", {
                size: [canvas.len(30), canvas.len(126)],
                position: canvas.pt(256, 256),
                radius: canvas.len(15),
              }),
              fillShape("Glyph color", colors.secondary),
            ],
            { a: canvas.pt(256, 256), p: canvas.pt(256, 256), r: rotation },
          ),
        );
      }
    }

    const shakeDistance = 12 * canvas.scale;
    const startShake = frameAt(ctx, 0.38);
    const position = showShake
      ? animated(
          [
            { t: 0, s: [cx, cy] },
            { t: startShake, s: [cx, cy] },
            { t: frameAt(ctx, 0.47), s: [cx - shakeDistance, cy] },
            { t: frameAt(ctx, 0.56), s: [cx + shakeDistance * 0.85, cy] },
            { t: frameAt(ctx, 0.65), s: [cx - shakeDistance * 0.65, cy] },
            { t: frameAt(ctx, 0.74), s: [cx + shakeDistance * 0.45, cy] },
            { t: frameAt(ctx, 0.83), s: [cx - shakeDistance * 0.25, cy] },
            { t: frameAt(ctx, 0.94), s: [cx, cy] },
            { t: frames, s: [cx, cy] },
          ],
          BEZIERS.standard,
        )
      : [cx, cy];

    layers.push(
      shapeLayer({
        name: "Alert",
        index: 1,
        outFrame: frames,
        transform: {
          a: [cx, cy],
          p: position,
          s: animated(
            [
              { t: 0, s: [60, 60] },
              { t: frameAt(ctx, 0.22), s: [108, 108] },
              { t: frameAt(ctx, 0.34), s: [100, 100] },
            ],
            BEZIERS.easeOut,
          ),
          o: animated(
            [
              { t: 0, s: 0 },
              { t: frameAt(ctx, 0.12), s: 100 },
            ],
            BEZIERS.easeOut,
          ),
        },
        shapes: [
          ...glyphGroups,
          shapeGroup("Badge", [
            ellipseShape("Badge circle", {
              size: [canvas.len(300), canvas.len(300)],
              position: [cx, cy],
            }),
            fillShape("Badge fill", colors.primary),
          ]),
        ],
      }),
    );

    return { layers };
  },
};
