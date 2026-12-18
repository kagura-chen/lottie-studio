import { BEZIERS } from "../easing.js";
import {
  animated,
  ellipseShape,
  fillShape,
  pathShape,
  shapeGroup,
  shapeLayer,
  strokeShape,
  trimPathShape,
} from "../lottie/builder.js";
import type { LottieLayer, TemplateDefinition } from "../types.js";
import { frameAt, paramBoolean, paramNumber } from "./helpers.js";

export const successCheck: TemplateDefinition = {
  id: "success-check",
  name: "Success Check",
  tagline: "A filled badge that pops in, draws a ring, then writes a checkmark.",
  useWhen: "After a save, payment, upload, or form submission succeeds.",
  keywords: ["success", "check", "done", "complete", "confirm"],
  params: {
    showRing: {
      type: "boolean",
      label: "Draw-on ring",
      default: true,
      description: "Draw a thin ring around the badge.",
    },
    pop: {
      type: "boolean",
      label: "Pop",
      default: true,
      description: "Add a small overshoot when the badge appears.",
    },
    strokeWidth: {
      type: "number",
      label: "Check weight",
      default: 36,
      min: 18,
      max: 64,
      step: 2,
      description: "Checkmark stroke weight in design pixels (512 box).",
    },
    ringWidth: {
      type: "number",
      label: "Ring weight",
      default: 14,
      min: 4,
      max: 24,
      step: 1,
    },
  },
  defaultDurationSec: 1.4,
  defaultLoop: false,
  defaultColors: { primary: "#10B981", secondary: "#FFFFFF", accent: "#34D399" },
  defaultEasing: "standard",
  contrastPairs: [["primary", "secondary"]],
  build(ctx) {
    const { canvas, colors, frames } = ctx;
    const showRing = paramBoolean(ctx, "showRing");
    const pop = paramBoolean(ctx, "pop");
    const strokeWidth = canvas.len(paramNumber(ctx, "strokeWidth"));
    const ringWidth = canvas.len(paramNumber(ctx, "ringWidth"));
    const [cx, cy] = canvas.pt(256, 256);
    const layers: LottieLayer[] = [];
    let index = 1;

    const check = canvas.path("M 190 262 L 236 308 L 330 204");
    const checkStart = frameAt(ctx, 0.26);
    const checkEnd = frameAt(ctx, 0.68);
    layers.push(
      shapeLayer({
        name: "Check",
        index: index++,
        outFrame: frames,
        transform: { a: [cx, cy], p: [cx, cy] },
        shapes: [
          shapeGroup("Check stroke", [
            pathShape("Check path", check),
            strokeShape("Check color", colors.secondary, strokeWidth, 100, 2, 2),
            trimPathShape(
              "Draw",
              0,
              animated(
                [
                  { t: checkStart, s: 0 },
                  { t: checkEnd, s: 100 },
                ],
                BEZIERS.gentle,
              ),
            ),
          ]),
        ],
      }),
    );

    if (showRing) {
      const ringStart = frameAt(ctx, 0.04);
      const ringEnd = frameAt(ctx, 0.56);
      layers.push(
        shapeLayer({
          name: "Ring",
          index: index++,
          outFrame: frames,
          transform: { a: [cx, cy], p: [cx, cy], r: -90 },
          shapes: [
            shapeGroup("Ring stroke", [
              ellipseShape("Ring path", {
                size: [canvas.len(336), canvas.len(336)],
                position: [cx, cy],
              }),
              strokeShape("Ring color", colors.accent, ringWidth, 100, 2, 2),
              trimPathShape(
                "Ring draw",
                0,
                animated(
                  [
                    { t: ringStart, s: 0 },
                    { t: ringEnd, s: 100 },
                  ],
                  BEZIERS.gentle,
                ),
              ),
            ]),
          ],
        }),
      );
    }

    const discScale = pop
      ? animated(
          [
            { t: 0, s: [70, 70] },
            { t: frameAt(ctx, 0.34), s: [108, 108] },
            { t: frameAt(ctx, 0.5), s: [100, 100] },
          ],
          BEZIERS.easeOut,
        )
      : animated(
          [
            { t: 0, s: [70, 70] },
            { t: frameAt(ctx, 0.42), s: [100, 100] },
          ],
          BEZIERS.easeOut,
        );
    layers.push(
      shapeLayer({
        name: "Badge",
        index: index++,
        outFrame: frames,
        transform: {
          a: [cx, cy],
          p: [cx, cy],
          s: discScale,
          o: animated(
            [
              { t: 0, s: 0 },
              { t: frameAt(ctx, 0.12), s: 100 },
            ],
            BEZIERS.easeOut,
          ),
        },
        shapes: [
          shapeGroup("Badge fill", [
            ellipseShape("Badge circle", {
              size: [canvas.len(304), canvas.len(304)],
              position: [cx, cy],
            }),
            fillShape("Badge color", colors.primary),
          ]),
        ],
      }),
    );

    return { layers };
  },
};
