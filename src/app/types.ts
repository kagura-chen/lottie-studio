export type ParamValue = number | boolean | string;

export interface UIParamDef {
  key: string;
  type: "number" | "boolean" | "enum";
  label: string;
  default: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  description?: string;
}

export interface UITemplate {
  id: string;
  name: string;
  tagline: string;
  useWhen: string;
  keywords: string[];
  defaultDurationSec: number;
  defaultLoop: boolean;
  defaultEasing: string;
  defaultColors: { primary: string; secondary: string; accent: string };
  params: UIParamDef[];
}

export interface UISpec {
  id: string;
  name: string;
  templateId: string;
  size: { width: number; height: number };
  durationSec: number;
  fps: number;
  background: string;
  colors: { primary: string; secondary: string; accent: string };
  easing: string;
  loop: boolean;
  params: Record<string, ParamValue>;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface UIQuality {
  sizeBytes: number;
  sizeKb: number;
  durationSec: number;
  fps: number;
  frames: number;
  layerCount: number;
  shapeCount: number;
  reducedMotionFrame: number;
  warnings: Array<{ code: string; message: string; severity: string }>;
}

export interface UIMotion {
  spec: UISpec;
  lottie: Record<string, unknown>;
  quality: UIQuality;
}

export interface UIExportFile {
  path: string;
  relativePath: string;
  bytes: number;
}

export interface UIExportResult {
  motionId: string;
  format: string;
  files: UIExportFile[];
  code?: { fileName: string; language: string; content: string };
  componentName: string;
  outputDir: string;
}
