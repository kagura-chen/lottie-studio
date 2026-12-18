import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  compileContent,
  createContent,
  normalizeHex,
  parseSvgPath,
  StudioError,
  TEMPLATES,
  TEMPLATE_IDS,
  updateContent,
  validateBackground,
} from "../src/core/index.js";

function walk(value: unknown, visit: (value: unknown) => void): void {
  visit(value);
  if (Array.isArray(value)) {
    for (const item of value) walk(item, visit);
  } else if (typeof value === "object" && value !== null) {
    for (const item of Object.values(value)) walk(item, visit);
  }
}

describe("colors", () => {
  it("normalizes 3 and 6 digit hex colors", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex("10b981")).toBe("#10b981");
  });

  it("rejects invalid colors", () => {
    expect(() => normalizeHex("red")).toThrow(StudioError);
    expect(() => normalizeHex("#12345")).toThrow(StudioError);
  });

  it("computes WCAG contrast", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
  });
});

describe("SVG path parsing", () => {
  it("converts a cubic path into Lottie vertices and relative tangents", () => {
    const path = parseSvgPath("M 0 0 C 10 0 20 10 20 20 L 0 20 Z");
    expect(path.c).toBe(true);
    expect(path.v[0]).toEqual([0, 0]);
    expect(path.o[0]).toEqual([10, 0]);
    expect(path.v[1]).toEqual([20, 20]);
    expect(path.i[1]).toEqual([0, -10]);
  });

  it("rejects multiple subpaths and arcs", () => {
    expect(() => parseSvgPath("M0 0 L10 0 Z M20 20 L30 20 Z")).toThrow(StudioError);
    expect(() => parseSvgPath("M0 0 A10 10 0 0 1 20 20")).toThrow(StudioError);
  });
});

describe("motion content", () => {
  it("creates defaults from the template", () => {
    const content = createContent({ templateId: "success-check" });
    expect(content.name).toBe("Success Check");
    expect(content.size).toEqual({ width: 512, height: 512 });
    expect(content.durationSec).toBe(1.4);
    expect(content.fps).toBe(30);
    expect(content.easing).toBe("standard");
    expect(content.loop).toBe(false);
    expect(content.params.showRing).toBe(true);
  });

  it("applies brand colors over template defaults", () => {
    const content = createContent({
      templateId: "success-check",
      colors: { primary: "#111111" },
    });
    expect(content.colors).toEqual({
      primary: "#111111",
      secondary: "#ffffff",
      accent: "#34d399",
    });
  });

  it("rejects unknown params with valid keys in the message", () => {
    expect(() =>
      createContent({ templateId: "success-check", params: { nope: 1 } }),
    ).toThrowError(/Valid parameters: showRing, pop, strokeWidth, ringWidth/);
  });

  it("validates duration, size, background and easing", () => {
    expect(() => createContent({ templateId: "success-check", durationSec: 0.1 })).toThrow(StudioError);
    expect(() => createContent({ templateId: "success-check", size: { width: 20, height: 512 } })).toThrow(StudioError);
    expect(() => createContent({ templateId: "success-check", background: "red" })).toThrow(StudioError);
    expect(validateBackground("#FFF")).toBe("#ffffff");
    expect(validateBackground("transparent")).toBe("transparent");
    // @ts-expect-error verifying runtime validation of a bad enum
    expect(() => createContent({ templateId: "success-check", easing: "bouncy" })).toThrow(StudioError);
  });

  it("resets params and loop when switching templates", () => {
    const current = createContent({
      templateId: "success-check",
      name: "Success Check",
      params: { strokeWidth: 20 },
      loop: true,
      colors: { primary: "#123456" },
    });
    const next = updateContent(current, { templateId: "error-shake" });
    expect(next.templateId).toBe("error-shake");
    expect(next.name).toBe("Error Shake");
    expect(next.params).toEqual({ symbol: "exclamation", showShake: true });
    expect(next.loop).toBe(false);
    // Brand colors are sticky across templates.
    expect(next.colors.primary).toBe("#123456");
  });

  it("keeps a custom name when switching templates", () => {
    const current = createContent({ templateId: "success-check", name: "Saved!" });
    const next = updateContent(current, { templateId: "like-heart" });
    expect(next.name).toBe("Saved!");
  });

  it("merges params without dropping existing values", () => {
    const current = createContent({ templateId: "success-check", params: { strokeWidth: 20 } });
    const next = updateContent(current, { params: { pop: false } });
    expect(next.params).toMatchObject({ pop: false, strokeWidth: 20 });
  });
});

describe("compiler and templates", () => {
  it("exposes exactly the curated templates", () => {
    expect(TEMPLATE_IDS).toEqual([
      "success-check",
      "loading-spinner",
      "bell-notification",
      "like-heart",
      "error-shake",
      "fade-slide-in",
    ]);
  });

  for (const template of TEMPLATES) {
    it(`compiles ${template.id} into a finite, in-range Lottie animation`, () => {
      const content = createContent({ templateId: template.id });
      const { lottie, quality } = compileContent(content);
      expect(lottie.v).toBe("5.12.2");
      expect(lottie.w).toBe(512);
      expect(lottie.h).toBe(512);
      expect(lottie.op).toBe(quality.frames);
      expect(lottie.layers.length).toBeGreaterThan(0);
      expect(quality.sizeBytes).toBeGreaterThan(100);
      expect(quality.sizeBytes).toBeLessThan(60_000);
      expect(quality.layerCount).toBe(lottie.layers.length);
      expect(quality.shapeCount).toBeGreaterThan(0);
      expect(quality.warnings.filter((warning) => warning.code === "large-file")).toEqual([]);

      walk(lottie, (value) => {
        if (typeof value === "number") {
          expect(Number.isFinite(value)).toBe(true);
        }
        if (
          typeof value === "object" &&
          value !== null &&
          "t" in value &&
          typeof (value as { t: unknown }).t === "number"
        ) {
          const t = (value as { t: number }).t;
          expect(t).toBeGreaterThanOrEqual(0);
          expect(t).toBeLessThanOrEqual(quality.frames);
        }
      });
    });
  }

  it("adds a solid background layer when a background color is set", () => {
    const content = createContent({
      templateId: "success-check",
      background: "#0b1020",
    });
    const { lottie } = compileContent(content);
    const last = lottie.layers[lottie.layers.length - 1] as Record<string, unknown>;
    expect(last.ty).toBe(1);
    expect(last.sc).toBe("#0b1020");
  });

  it("renders at non-square sizes by fitting the design box", () => {
    const content = createContent({
      templateId: "loading-spinner",
      size: { width: 640, height: 240 },
    });
    const { lottie } = compileContent(content);
    expect(lottie.w).toBe(640);
    expect(lottie.h).toBe(240);
  });

  it("warns when template colors are too close to read", () => {
    const content = createContent({
      templateId: "success-check",
      colors: { primary: "#f8fafc", secondary: "#ffffff", accent: "#34d399" },
    });
    const { quality } = compileContent(content);
    expect(quality.warnings.some((warning) => warning.code === "low-contrast")).toBe(true);
  });

  it("warns when a looping template has loop turned off", () => {
    const content = createContent({ templateId: "loading-spinner", loop: false });
    const { quality } = compileContent(content);
    expect(quality.warnings.some((warning) => warning.code === "loop-off")).toBe(true);
  });

  it("is deterministic for the same content", () => {
    const content = createContent({ templateId: "bell-notification" });
    expect(JSON.stringify(compileContent(content).lottie)).toBe(
      JSON.stringify(compileContent(content).lottie),
    );
  });
});
