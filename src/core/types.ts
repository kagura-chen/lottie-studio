export type EasingName = "gentle" | "standard" | "snappy";

export type ParamValue = number | boolean | string;

export interface BrandColors {
  primary: string;
  secondary: string;
  accent: string;
}

export type PartialBrandColors = Partial<BrandColors>;

export interface MotionSize {
  width: number;
  height: number;
}

/**
 * Everything that defines what a motion looks like. Metadata (id, revision,
 * timestamps) lives on MotionSpec so this object can round-trip through
 * create/update and the preview UI.
 */
export interface MotionContent {
  name: string;
  templateId: string;
  size: MotionSize;
  durationSec: number;
  fps: number;
  /** "transparent" or a hex color. */
  background: string;
  colors: BrandColors;
  easing: EasingName;
  loop: boolean;
  params: Record<string, ParamValue>;
}

export interface MotionSpec extends MotionContent {
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMotionInput {
  templateId: string;
  name?: string;
  colors?: PartialBrandColors;
  durationSec?: number;
  size?: MotionSize;
  background?: string;
  easing?: EasingName;
  loop?: boolean;
  params?: Record<string, ParamValue>;
}

export interface MotionChanges {
  templateId?: string;
  name?: string;
  colors?: PartialBrandColors;
  durationSec?: number;
  size?: MotionSize;
  background?: string;
  easing?: EasingName;
  loop?: boolean;
  params?: Record<string, ParamValue>;
}

export interface NumberParamDef {
  type: "number";
  label: string;
  default: number;
  min?: number;
  max?: number;
  step?: number;
  description?: string;
}

export interface BooleanParamDef {
  type: "boolean";
  label: string;
  default: boolean;
  description?: string;
}

export interface EnumParamDef {
  type: "enum";
  label: string;
  default: string;
  options: string[];
  description?: string;
}

export type ParamDef = NumberParamDef | BooleanParamDef | EnumParamDef;

export type RgbaTuple = [number, number, number, number];

export interface CanvasMapper {
  /** Output width. */
  w: number;
  /** Output height. */
  h: number;
  /** Scale factor from the 512x512 design space to the shorter output side. */
  scale: number;
  cx: number;
  cy: number;
  /** Map a design-space point (0..512 box, centered at 256) to output coordinates. */
  pt(x: number, y: number): [number, number];
  /** Scale a design-space length to output coordinates. */
  len(value: number): number;
  /** Parse an SVG path in design space and map it to output coordinates. */
  path(d: string): LottiePath;
}

export interface BuildContext {
  width: number;
  height: number;
  frames: number;
  fps: number;
  colors: {
    primary: RgbaTuple;
    secondary: RgbaTuple;
    accent: RgbaTuple;
  };
  colorsHex: BrandColors;
  ease: EasingName;
  params: Record<string, ParamValue>;
  canvas: CanvasMapper;
}

export interface TemplateScene {
  layers: LottieLayer[];
  loopRecommended?: boolean;
  notes?: string[];
}

export interface TemplateDefinition {
  id: string;
  name: string;
  /** One-line description of what it looks like. */
  tagline: string;
  /** When a user should reach for this template. */
  useWhen: string;
  keywords: string[];
  params: Record<string, ParamDef>;
  defaultDurationSec: number;
  defaultLoop: boolean;
  defaultColors: BrandColors;
  defaultEasing?: EasingName;
  /** Color pairs that are drawn on top of each other and should stay legible. */
  contrastPairs?: Array<[keyof BrandColors, keyof BrandColors]>;
  build(ctx: BuildContext): TemplateScene;
}

export type LottieColor = [number, number, number, number];

export interface LottiePath {
  i: number[][];
  o: number[][];
  v: number[][];
  c: boolean;
}

export interface LottieProp {
  a: 0 | 1;
  k: unknown;
}

export interface LottieLayer {
  [key: string]: unknown;
}

export interface LottieAnimation {
  [key: string]: unknown;
  v: string;
  fr: number;
  ip: number;
  op: number;
  w: number;
  h: number;
  nm: string;
  ddd: 0;
  assets: unknown[];
  layers: LottieLayer[];
}

export interface QualityWarning {
  code: string;
  message: string;
  severity: "warning" | "info";
}

export interface QualityReport {
  sizeBytes: number;
  sizeKb: number;
  durationSec: number;
  fps: number;
  frames: number;
  layerCount: number;
  shapeCount: number;
  /** A representative final frame, used as the static poster for reduced motion. */
  reducedMotionFrame: number;
  warnings: QualityWarning[];
}

export interface CompileResult {
  lottie: LottieAnimation;
  quality: QualityReport;
}
