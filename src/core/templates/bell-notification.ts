import { rgba, darken } from "../colors.js";
import { BEZIERS } from "../easing.js";
import {
  animated,
  ellipseShape,
  fillShape,
  pathShape,
  shapeGroup,
  shapeLayer,
  strokeShape,
} from "../lottie/builder.js";
import type { LottieLayer, TemplateDefinition } from "../types.js";
import { frameAt, paramBoolean, paramNumber } from "./helpers.js";

const BELL_PATH =
  "M256 150 C300 150 330 180 334 230 C338 280 342 320 364 344 C368 349 365 356 358 356 L154 356 C147 356 144 349 148 344 C170 320 174 280 178 230 C182 180 212 150 256 150 Z";

function swingFrames(ctx: Parameters<TemplateDefinition["build"]>[0], amplitude: number) {
  const at = (fraction: number) => frameAt(ctx, fraction);
  return [
    { t: 0, s: 0 },
    { t: at(0.14), s: -amplitude },
    { t: at(0.34), s: amplitude * 0.82 },
    { t: at(0.52), s: -amplitude * 0.62 },
    { t: at(0.68), s: amplitude * 0.42 },
    { t: at(0.82), s: -amplitude * 0.24 },
    { t: at(0.92), s: amplitude * 0.12 },
    { t: ctx.frames, s: 0 },
  ];
}

export const bellNotification: TemplateDefinition = {
  id: "bell-notification",
  name: "Notification Bell",
  tagline: "A bell swings, then a badge pops in at its shoulder.",
  useWhen: "For new messages, reminders, alerts or unread indicators.",
  keywords: ["bell", "notification", "alert", "reminder", "unread"],
  params: {
    swingDeg: {
      type: "number",
      label: "Swing",
      default: 14,
      min: 4,
      max: 30,
      step: 1,
      description: "Peak swing angle in degrees.",
    },
    badge: {
      type: "boolean",
      label: "Notification badge",
      default: true,
      description: "Pop in a colored dot at the top right.",
    },
  },
  defaultDurationSec: 1.6,
  defaultLoop: false,
  defaultColors: { primary: "#F59E0B", secondary: "#FFFFFF", accent: "#EF4444" },
  defaultEasing: "standard",
  contrastPairs: [["accent", "secondary"]],
  build(ctx) {
    const { canvas, colors, colorsHex, frames } = ctx;
    const swing = paramNumber(ctx, "swingDeg");
    const showBadge = paramBoolean(ctx, "badge");
    const pivot = canvas.pt(256, 140);
    const layers: LottieLayer[] = [];
    let index = 1;

    if (showBadge) {
      const badgeCenter = canvas.pt(352, 148);
      const start = frameAt(ctx, 0.46);
      layers.push(
        shapeLayer({
          name: "Badge",
          index: index++,
          outFrame: frames,
          transform: {
            a: badgeCenter,
            p: badgeCenter,
            s: animated(
              [
                { t: start, s: [0, 0] },
                { t: frameAt(ctx, 0.6), s: [116, 116] },
                { t: frameAt(ctx, 0.7), s: [100, 100] },
              ],
              BEZIERS.easeOut,
            ),
            o: animated(
              [
                { t: start, s: 0 },
                { t: start + 1, s: 100 },
              ],
              BEZIERS.linear,
            ),
          },
          shapes: [
            shapeGroup("Badge dot", [
              ellipseShape("Badge circle", {
                size: [canvas.len(72), canvas.len(72)],
                position: badgeCenter,
              }),
              fillShape("Badge fill", colors.accent),
              strokeShape("Badge border", colors.secondary, canvas.len(10), 100, 2, 2),
            ]),
          ],
        }),
      );
    }

    layers.push(
      shapeLayer({
        name: "Bell",
        index: index++,
        outFrame: frames,
        transform: {
          a: pivot,
          p: pivot,
          r: animated(swingFrames(ctx, swing), BEZIERS.standard),
        },
        shapes: [
          shapeGroup("Bell body", [
            ellipseShape("Bell knob", {
              size: [canvas.len(30), canvas.len(30)],
              position: canvas.pt(256, 139),
            }),
            pathShape("Bell outline", canvas.path(BELL_PATH)),
            fillShape("Bell fill", colors.primary),
          ]),
        ],
      }),
    );

    layers.push(
      shapeLayer({
        name: "Clapper",
        index: index++,
        outFrame: frames,
        transform: {
          a: pivot,
          p: pivot,
          r: animated(swingFrames(ctx, swing * 1.6), BEZIERS.standard),
        },
        shapes: [
          shapeGroup("Clapper dot", [
            ellipseShape("Clapper circle", {
              size: [canvas.len(44), canvas.len(44)],
              position: canvas.pt(256, 376),
            }),
            fillShape("Clapper fill", rgba(darken(colorsHex.primary, 0.22))),
          ]),
        ],
      }),
    );

    return { layers };
  },
};
