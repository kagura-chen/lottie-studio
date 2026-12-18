import { BEZIERS } from "../easing.js";
import {
  animated,
  ellipseShape,
  fillShape,
  rectShape,
  shapeGroup,
  shapeLayer,
  strokeShape,
} from "../lottie/builder.js";
import type { LottieLayer, TemplateDefinition } from "../types.js";
import { frameAt, paramBoolean, paramNumber, paramString } from "./helpers.js";

export const fadeSlideIn: TemplateDefinition = {
  id: "fade-slide-in",
  name: "Card Slide In",
  tagline: "A UI card with two text bars slides in and fades up.",
  useWhen: "For list items, toasts, onboarding cards or empty-state panels entering the screen.",
  keywords: ["card", "enter", "slide", "fade", "list", "panel", "toast"],
  params: {
    card: {
      type: "boolean",
      label: "Card surface",
      default: true,
      description: "Draw a subtle card behind the content bars.",
    },
    direction: {
      type: "enum",
      label: "Direction",
      default: "up",
      options: ["up", "down"],
      description: "up enters from below; down enters from above.",
    },
    distance: {
      type: "number",
      label: "Travel",
      default: 28,
      min: 8,
      max: 64,
      step: 4,
      description: "Travel distance in design pixels (512 box).",
    },
  },
  defaultDurationSec: 1.1,
  defaultLoop: false,
  defaultColors: { primary: "#3B82F6", secondary: "#FFFFFF", accent: "#93C5FD" },
  defaultEasing: "gentle",
  build(ctx) {
    const { canvas, colors, frames } = ctx;
    const showCard = paramBoolean(ctx, "card");
    const direction = paramString(ctx, "direction");
    const travel = canvas.len(paramNumber(ctx, "distance"));
    const [cx, cy] = canvas.pt(256, 256);
    const sign = direction === "up" ? 1 : -1;
    const layers: LottieLayer[] = [];
    let index = 1;

    const contentStart = frameAt(ctx, 0.08);
    layers.push(
      shapeLayer({
        name: "Content",
        index: index++,
        outFrame: frames,
        transform: {
          a: [cx, cy],
          p: animated(
            [
              { t: 0, s: [cx, cy + sign * travel * 1.2] },
              { t: contentStart, s: [cx, cy + sign * travel * 1.2] },
              { t: frameAt(ctx, 0.7), s: [cx, cy] },
            ],
            BEZIERS.gentle,
          ),
          o: animated(
            [
              { t: contentStart, s: 0 },
              { t: frameAt(ctx, 0.36), s: 100 },
            ],
            BEZIERS.easeOut,
          ),
        },
        shapes: [
          shapeGroup("Title bar", [
            rectShape("Title", {
              size: [canvas.len(180), canvas.len(16)],
              position: canvas.pt(194, 236),
              radius: canvas.len(8),
            }),
            fillShape("Title color", colors.primary, 92),
          ]),
          shapeGroup("Subtitle bar", [
            rectShape("Subtitle", {
              size: [canvas.len(240), canvas.len(12)],
              position: canvas.pt(224, 272),
              radius: canvas.len(6),
            }),
            fillShape("Subtitle color", colors.primary, 46),
          ]),
          shapeGroup("Accent", [
            ellipseShape("Accent dot", {
              size: [canvas.len(24), canvas.len(24)],
              position: canvas.pt(392, 256),
            }),
            fillShape("Accent color", colors.accent),
          ]),
        ],
      }),
    );

    if (showCard) {
      layers.push(
        shapeLayer({
          name: "Card",
          index: index++,
          outFrame: frames,
          transform: {
            a: [cx, cy],
            p: animated(
              [
                { t: 0, s: [cx, cy + sign * travel] },
                { t: frameAt(ctx, 0.6), s: [cx, cy] },
              ],
              BEZIERS.gentle,
            ),
            o: animated(
              [
                { t: 0, s: 0 },
                { t: frameAt(ctx, 0.3), s: 100 },
              ],
              BEZIERS.easeOut,
            ),
            s: animated(
              [
                { t: 0, s: [98, 98] },
                { t: frameAt(ctx, 0.6), s: [100, 100] },
              ],
              BEZIERS.gentle,
            ),
          },
          shapes: [
            shapeGroup("Card surface", [
              rectShape("Card", {
                size: [canvas.len(360), canvas.len(140)],
                position: [cx, cy],
                radius: canvas.len(28),
              }),
              fillShape("Card fill", colors.primary, 10),
              strokeShape("Card border", colors.primary, canvas.len(2), 30, 2, 2),
            ]),
          ],
        }),
      );
    }

    return { layers };
  },
};
