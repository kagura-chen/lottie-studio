import { BEZIERS } from "../easing.js";
import {
  animated,
  ellipseShape,
  fillShape,
  pathShape,
  shapeGroup,
  shapeLayer,
} from "../lottie/builder.js";
import type { LottieLayer, TemplateDefinition } from "../types.js";
import { frameAt, paramBoolean } from "./helpers.js";

const HEART_PATH =
  "M256 410 C140 330 96 270 96 206 C96 146 140 112 190 112 C222 112 246 130 256 154 C266 130 290 112 322 112 C372 112 416 146 416 206 C416 270 372 330 256 410 Z";

export const likeHeart: TemplateDefinition = {
  id: "like-heart",
  name: "Like Heart",
  tagline: "A heart pops in with a soft overshoot and a burst of dots.",
  useWhen: "When a user favorites, likes, or saves an item.",
  keywords: ["heart", "like", "favorite", "love", "reaction"],
  params: {
    burst: {
      type: "boolean",
      label: "Burst",
      default: true,
      description: "Send out a ring of small dots behind the heart.",
    },
  },
  defaultDurationSec: 1.2,
  defaultLoop: false,
  defaultColors: { primary: "#F43F5E", secondary: "#FFFFFF", accent: "#FB7185" },
  defaultEasing: "standard",
  contrastPairs: [["primary", "secondary"]],
  build(ctx) {
    const { canvas, colors, frames } = ctx;
    const showBurst = paramBoolean(ctx, "burst");
    const [cx, cy] = canvas.pt(256, 256);
    const layers: LottieLayer[] = [];
    let index = 1;

    layers.push(
      shapeLayer({
        name: "Heart",
        index: index++,
        outFrame: frames,
        transform: {
          a: [cx, cy],
          p: [cx, cy],
          s: animated(
            [
              { t: 0, s: [55, 55] },
              { t: frameAt(ctx, 0.28), s: [112, 112] },
              { t: frameAt(ctx, 0.46), s: [96, 96] },
              { t: frameAt(ctx, 0.6), s: [100, 100] },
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
          shapeGroup(
            "Highlight",
            [
              ellipseShape("Highlight dot", {
                size: [canvas.len(46), canvas.len(20)],
                position: canvas.pt(198, 196),
              }),
              fillShape("Highlight color", colors.secondary, 65),
            ],
            { p: canvas.pt(198, 196), a: canvas.pt(198, 196), r: -35 },
          ),
          shapeGroup("Heart fill", [
            pathShape("Heart path", canvas.path(HEART_PATH)),
            fillShape("Heart color", colors.primary),
          ]),
        ],
      }),
    );

    if (showBurst) {
      const start = frameAt(ctx, 0.34);
      const end = frameAt(ctx, 0.78);
      const startRadius = 172 * canvas.scale;
      const endRadius = 228 * canvas.scale;
      for (let dot = 0; dot < 6; dot += 1) {
        const angle = ((30 + dot * 60) * Math.PI) / 180;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        layers.push(
          shapeLayer({
            name: `Burst ${dot + 1}`,
            index: index++,
            inFrame: start,
            outFrame: frames,
            transform: {
              p: animated(
                [
                  { t: start, s: [cx + dx * startRadius, cy + dy * startRadius] },
                  { t: end, s: [cx + dx * endRadius, cy + dy * endRadius] },
                ],
                BEZIERS.easeOut,
              ),
                  s: animated(
                    [
                      { t: start, s: [100, 100] },
                      { t: end, s: [55, 55] },
                ],
                BEZIERS.easeOut,
              ),
              o: animated(
                [
                  { t: start, s: 100 },
                  { t: end, s: 0 },
                ],
                BEZIERS.easeOut,
              ),
            },
            shapes: [
              shapeGroup("Dot", [
                ellipseShape("Dot circle", {
                  size: [canvas.len(24), canvas.len(24)],
                  position: [0, 0],
                }),
                fillShape("Dot color", dot % 2 === 0 ? colors.accent : colors.primary),
              ]),
            ],
          }),
        );
      }
    }

    return { layers };
  },
};
