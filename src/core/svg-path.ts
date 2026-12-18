import { StudioError } from "./errors.js";
import type { LottiePath } from "./types.js";

type Point = [number, number];

interface Vertex {
  v: Point;
  i: Point;
  o: Point;
}

const ARG_COUNTS: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  Z: 0,
};

function isCommand(token: string): boolean {
  return /^[A-Za-z]$/.test(token);
}

function tokenize(d: string): string[] {
  const tokens = d.match(/[A-Za-z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g);
  if (!tokens) {
    throw new StudioError("INVALID_INPUT", "Empty SVG path.");
  }
  return tokens;
}

/**
 * Convert an SVG path using M/L/H/V/C/S/Q/T/Z commands (absolute or relative)
 * into a single Lottie bezier path. Arcs (A) and multiple subpaths are rejected
 * because a Lottie shape path carries a single closed flag.
 */
export function parseSvgPath(d: string): LottiePath {
  const tokens = tokenize(d);
  let index = 0;
  let command = "";
  let current: Point = [0, 0];
  let start: Point = [0, 0];
  let vertices: Vertex[] = [];
  let subpathCount = 0;
  let closed = false;
  let previousCommand = "";
  let previousCubicControl: Point = [0, 0];
  let previousQuadControl: Point = [0, 0];

  const nextNumber = (): number => {
    const token = tokens[index++];
    if (token === undefined || isCommand(token)) {
      throw new StudioError("INVALID_INPUT", `Invalid SVG path: expected a number near "${command}".`);
    }
    return Number(token);
  };

  const addVertex = (point: Point, incoming: Point = [0, 0]): void => {
    vertices.push({ v: point, i: incoming, o: [0, 0] });
  };

  const last = (): Vertex | undefined => vertices[vertices.length - 1];

  const beginSubpath = (point: Point): void => {
    if (vertices.length > 0) {
      throw new StudioError(
        "INVALID_INPUT",
        "SVG paths with multiple subpaths are not supported in this version.",
      );
    }
    subpathCount += 1;
    addVertex(point);
    start = point;
    current = point;
  };

  const cubicTo = (c1: Point, c2: Point, point: Point): void => {
    const from = last();
    if (!from) {
      throw new StudioError("INVALID_INPUT", "SVG path must start with M.");
    }
    from.o = [c1[0] - from.v[0], c1[1] - from.v[1]];
    addVertex(point, [c2[0] - point[0], c2[1] - point[1]]);
    current = point;
  };

  const quadTo = (control: Point, point: Point): void => {
    const from = last();
    if (!from) {
      throw new StudioError("INVALID_INPUT", "SVG path must start with M.");
    }
    const p0 = from.v;
    const c1: Point = [
      p0[0] + (2 / 3) * (control[0] - p0[0]),
      p0[1] + (2 / 3) * (control[1] - p0[1]),
    ];
    const c2: Point = [
      point[0] + (2 / 3) * (control[0] - point[0]),
      point[1] + (2 / 3) * (control[1] - point[1]),
    ];
    cubicTo(c1, c2, point);
  };

  while (index < tokens.length) {
    const token = tokens[index]!;
    if (isCommand(token)) {
      command = token;
      index += 1;
      if (command === "A" || command === "a") {
        throw new StudioError("INVALID_INPUT", "SVG arc commands (A) are not supported in this version.");
      }
      const upper = command.toUpperCase();
      if (!(upper in ARG_COUNTS)) {
        throw new StudioError("INVALID_INPUT", `Unsupported SVG path command "${command}".`);
      }
      if (upper !== "M" && vertices.length === 0) {
        throw new StudioError("INVALID_INPUT", "SVG path must start with M.");
      }
    } else if (!command) {
      throw new StudioError("INVALID_INPUT", "SVG path must start with M.");
    }

    if (!command) {
      throw new StudioError("INVALID_INPUT", "Invalid SVG path.");
    }
    const upper = command.toUpperCase();
    const relative = command !== upper;
    if (upper === "Z") {
      if (vertices.length >= 2) {
        const first = vertices[0]!;
        const finalVertex = vertices[vertices.length - 1]!;
        if (samePoint(first.v, finalVertex.v)) {
          first.i = finalVertex.i;
          vertices.pop();
        }
      }
      if (vertices.length > 1) {
        const lastVertex = vertices[vertices.length - 1]!;
        lastVertex.o = [0, 0];
        vertices[0]!.i = [0, 0];
        closed = true;
      }
      current = start;
      previousCommand = upper;
      command = "";
      continue;
    }

    if (index >= tokens.length || isCommand(tokens[index]!)) {
      // A command letter without arguments is allowed only for Z.
      throw new StudioError("INVALID_INPUT", `SVG path command "${command}" is missing arguments.`);
    }

    if (upper === "M") {
      const x = nextNumber();
      const y = nextNumber();
      const point: Point = relative ? [current[0] + x, current[1] + y] : [x, y];
      beginSubpath(point);
      previousCommand = "M";
      command = relative ? "l" : "L";
      continue;
    }

    if (upper === "L") {
      const x = nextNumber();
      const y = nextNumber();
      const point: Point = relative ? [current[0] + x, current[1] + y] : [x, y];
      addVertex(point);
      current = point;
    } else if (upper === "H") {
      const x = nextNumber();
      const point: Point = [relative ? current[0] + x : x, current[1]];
      addVertex(point);
      current = point;
    } else if (upper === "V") {
      const y = nextNumber();
      const point: Point = [current[0], relative ? current[1] + y : y];
      addVertex(point);
      current = point;
    } else if (upper === "C") {
      const x1 = nextNumber();
      const y1 = nextNumber();
      const x2 = nextNumber();
      const y2 = nextNumber();
      const x = nextNumber();
      const y = nextNumber();
      const c1: Point = relative ? [current[0] + x1, current[1] + y1] : [x1, y1];
      const c2: Point = relative ? [current[0] + x2, current[1] + y2] : [x2, y2];
      const point: Point = relative ? [current[0] + x, current[1] + y] : [x, y];
      cubicTo(c1, c2, point);
      previousCubicControl = c2;
    } else if (upper === "S") {
      const x2 = nextNumber();
      const y2 = nextNumber();
      const x = nextNumber();
      const y = nextNumber();
      const c2: Point = relative ? [current[0] + x2, current[1] + y2] : [x2, y2];
      const point: Point = relative ? [current[0] + x, current[1] + y] : [x, y];
      const from = last()!;
      const reflect =
        previousCommand === "C" || previousCommand === "S"
          ? ([2 * from.v[0] - previousCubicControl[0], 2 * from.v[1] - previousCubicControl[1]] as Point)
          : (from.v.slice() as Point);
      cubicTo(reflect, c2, point);
      previousCubicControl = c2;
    } else if (upper === "Q") {
      const qx = nextNumber();
      const qy = nextNumber();
      const x = nextNumber();
      const y = nextNumber();
      const control: Point = relative ? [current[0] + qx, current[1] + qy] : [qx, qy];
      const point: Point = relative ? [current[0] + x, current[1] + y] : [x, y];
      quadTo(control, point);
      previousQuadControl = control;
    } else if (upper === "T") {
      const x = nextNumber();
      const y = nextNumber();
      const from = last()!;
      const control: Point =
        previousCommand === "Q" || previousCommand === "T"
          ? [2 * from.v[0] - previousQuadControl[0], 2 * from.v[1] - previousQuadControl[1]]
          : (from.v.slice() as Point);
      const point: Point = relative ? [current[0] + x, current[1] + y] : [x, y];
      quadTo(control, point);
      previousQuadControl = control;
    }

    previousCommand = upper;
  }

  if (subpathCount === 0) {
    throw new StudioError("INVALID_INPUT", "SVG path must start with M.");
  }

  return {
    v: vertices.map((vertex) => vertex.v.slice()),
    i: vertices.map((vertex) => vertex.i.slice()),
    o: vertices.map((vertex) => vertex.o.slice()),
    c: closed,
  };
}

function samePoint(a: Point, b: Point): boolean {
  return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
}

/** Scale and translate a path. Tangents are scaled but not translated. */
export function transformPath(
  path: LottiePath,
  scale: number,
  offsetX: number,
  offsetY: number,
): LottiePath {
  return {
    v: path.v.map((point) => {
      const [x, y] = point as [number, number];
      return [round(x * scale + offsetX), round(y * scale + offsetY)];
    }),
    i: path.i.map((point) => {
      const [x, y] = point as [number, number];
      return [round(x * scale), round(y * scale)];
    }),
    o: path.o.map((point) => {
      const [x, y] = point as [number, number];
      return [round(x * scale), round(y * scale)];
    }),
    c: path.c,
  };
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
