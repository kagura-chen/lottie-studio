import type { Bezier } from "../easing.js";
import type {
  LottieAnimation,
  LottieColor,
  LottieLayer,
  LottiePath,
  LottieProp,
  RgbaTuple,
} from "../types.js";

export type ShapeItem = Record<string, unknown>;

export interface Keyframe<T extends number | number[]> {
  /** Frame number. */
  t: number;
  /** Value at this keyframe. Scalar properties are stored as one-element arrays. */
  s: T;
}

export function valueProp<T>(value: T): LottieProp {
  return { a: 0, k: value };
}

export function isLottieProp(value: unknown): value is LottieProp {
  return (
    typeof value === "object" &&
    value !== null &&
    "a" in value &&
    "k" in value &&
    ((value as LottieProp).a === 0 || (value as LottieProp).a === 1)
  );
}

export function toProp(value: number | number[] | LottieProp): LottieProp {
  return isLottieProp(value) ? value : valueProp(value);
}

function scalarArray(value: number | number[]): number[] {
  return Array.isArray(value) ? value : [value];
}

/**
 * Build a Lottie animated property. Every segment uses the same easing curve,
 * which keeps both `o` on the starting keyframe and `i` consistent regardless
 * of which side a player reads. Duplicate frames collapse to the last value.
 */
export function animated<T extends number | number[]>(
  frames: Array<Keyframe<T>>,
  easing: Bezier,
): LottieProp {
  const sorted = [...frames].sort((a, b) => a.t - b.t);
  const deduped: Array<Keyframe<T>> = [];
  for (const frame of sorted) {
    const previous = deduped[deduped.length - 1];
    if (previous && previous.t === frame.t) {
      deduped[deduped.length - 1] = frame;
    } else {
      deduped.push(frame);
    }
  }
  if (deduped.length === 0) {
    throw new Error("animated() requires at least one keyframe");
  }
  if (deduped.length === 1) {
    const only = deduped[0]!;
    return valueProp(Array.isArray(only.s) ? only.s : only.s);
  }
  const k: Array<Record<string, unknown>> = [];
  for (let index = 0; index < deduped.length; index += 1) {
    const frame = deduped[index]!;
    const values = scalarArray(frame.s);
    const entry: Record<string, unknown> = { t: frame.t, s: values };
    if (index < deduped.length - 1) {
      const dims = values.length;
      entry.o = {
        x: Array.from({ length: dims }, () => easing.x1),
        y: Array.from({ length: dims }, () => easing.y1),
      };
      entry.i = {
        x: Array.from({ length: dims }, () => easing.x2),
        y: Array.from({ length: dims }, () => easing.y2),
      };
    }
    k.push(entry);
  }
  return { a: 1, k };
}

export function scalarProp(value: number | LottieProp): LottieProp {
  return toProp(value);
}

function withIndices(items: ShapeItem[], startIndex = 0): ShapeItem[] {
  return items.map((item, offset) => ({
    ...item,
    ind: startIndex + offset,
    ix: startIndex + offset + 1,
    hd: item.hd ?? false,
  }));
}

interface GroupTransformInput {
  p?: number[] | LottieProp;
  a?: number[] | LottieProp;
  s?: number[] | LottieProp;
  r?: number | LottieProp;
  o?: number | LottieProp;
}

export function shapeGroup(
  name: string,
  items: ShapeItem[],
  transform?: GroupTransformInput,
): ShapeItem {
  const t: GroupTransformInput = transform ?? {};
  const tr: ShapeItem = {
    ty: "tr",
    nm: "Transform",
    p: toProp(t.p ?? [0, 0]),
    a: toProp(t.a ?? [0, 0]),
    s: toProp(t.s ?? [100, 100]),
    r: toProp(t.r ?? 0),
    o: toProp(t.o ?? 100),
    sk: valueProp(0),
    sa: valueProp(0),
  };
  const all = withIndices([...items, tr]);
  const lastIndex = all.length;
  return {
    ty: "gr",
    nm: name,
    np: items.length,
    cix: 2,
    bm: 0,
    ix: 1,
    hd: false,
    ind: lastIndex,
    it: all,
  };
}

export function ellipseShape(
  name: string,
  options: { size: [number, number]; position: [number, number]; opacity?: number },
): ShapeItem {
  return {
    ty: "el",
    nm: name,
    d: 1,
    s: valueProp(options.size),
    p: valueProp(options.position),
    hd: false,
    ...(options.opacity !== undefined ? { o: valueProp(options.opacity) } : {}),
  };
}

export function rectShape(
  name: string,
  options: {
    size: [number, number];
    position: [number, number];
    radius?: number;
    opacity?: number;
  },
): ShapeItem {
  return {
    ty: "rc",
    nm: name,
    d: 1,
    s: valueProp(options.size),
    p: valueProp(options.position),
    r: valueProp(options.radius ?? 0),
    hd: false,
    ...(options.opacity !== undefined ? { o: valueProp(options.opacity) } : {}),
  };
}

export function pathShape(name: string, path: LottiePath): ShapeItem {
  return {
    ty: "sh",
    nm: name,
    d: 1,
    ks: valueProp(path),
    hd: false,
  };
}

export function fillShape(
  name: string,
  color: RgbaTuple | LottieColor,
  opacity = 100,
): ShapeItem {
  return {
    ty: "fl",
    nm: name,
    c: valueProp(color),
    o: valueProp(opacity),
    r: 1,
    bm: 0,
    hd: false,
  };
}

export function strokeShape(
  name: string,
  color: RgbaTuple | LottieColor,
  width: number | LottieProp,
  opacity = 100,
  cap = 2,
  join = 2,
): ShapeItem {
  return {
    ty: "st",
    nm: name,
    c: valueProp(color),
    o: valueProp(opacity),
    w: toProp(width),
    lc: cap,
    lj: join,
    ml: 4,
    bm: 0,
    hd: false,
  };
}

export function trimPathShape(
  name: string,
  start: number | LottieProp,
  end: number | LottieProp,
  offset: number | LottieProp = 0,
): ShapeItem {
  return {
    ty: "tm",
    nm: name,
    s: toProp(start),
    e: toProp(end),
    o: toProp(offset),
    m: 1,
    hd: false,
  };
}

export interface LayerTransform {
  p?: number[] | LottieProp;
  a?: number[] | LottieProp;
  s?: number[] | LottieProp;
  r?: number | LottieProp;
  o?: number | LottieProp;
}

export interface ShapeLayerOptions {
  name: string;
  index: number;
  shapes: ShapeItem[];
  transform?: LayerTransform;
  inFrame?: number;
  outFrame: number;
  startFrame?: number;
}

export function shapeLayer(options: ShapeLayerOptions): LottieLayer {
  const t = options.transform ?? {};
  return {
    ddd: 0,
    ind: options.index,
    ty: 4,
    nm: options.name,
    sr: 1,
    ks: {
      o: toProp(t.o ?? 100),
      r: toProp(t.r ?? 0),
      p: toProp(t.p ?? [0, 0]),
      a: toProp(t.a ?? [0, 0]),
      s: toProp(t.s ?? [100, 100]),
    },
    ao: 0,
    shapes: options.shapes,
    ip: options.inFrame ?? 0,
    op: options.outFrame,
    st: options.startFrame ?? 0,
    bm: 0,
    hd: false,
  };
}

export function solidLayer(options: {
  name: string;
  index: number;
  width: number;
  height: number;
  color: string;
  outFrame: number;
}): LottieLayer {
  return {
    ddd: 0,
    ind: options.index,
    ty: 1,
    nm: options.name,
    sr: 1,
    ks: {
      o: valueProp(100),
      r: valueProp(0),
      p: valueProp([options.width / 2, options.height / 2, 0]),
      a: valueProp([options.width / 2, options.height / 2, 0]),
      s: valueProp([100, 100, 100]),
    },
    ao: 0,
    sw: options.width,
    sh: options.height,
    sc: options.color,
    ip: 0,
    op: options.outFrame,
    st: 0,
    bm: 0,
    hd: false,
  };
}

export function animation(options: {
  name: string;
  width: number;
  height: number;
  fps: number;
  frames: number;
  layers: LottieLayer[];
}): LottieAnimation {
  return {
    v: "5.12.2",
    fr: options.fps,
    ip: 0,
    op: options.frames,
    w: options.width,
    h: options.height,
    nm: options.name,
    ddd: 0,
    assets: [],
    layers: options.layers,
    markers: [],
  };
}
