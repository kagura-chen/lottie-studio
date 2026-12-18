import { StudioError } from "./errors.js";
import type { ParamValue, TemplateDefinition } from "./types.js";

/**
 * Merge provided params over template defaults and validate them against the
 * template's declared definitions. Unknown keys are rejected with the list of
 * valid keys so the calling agent can correct itself in one turn.
 */
export function resolveParams(
  template: TemplateDefinition,
  provided: Record<string, ParamValue> | undefined,
): Record<string, ParamValue> {
  const input = provided ?? {};
  const validKeys = Object.keys(template.params);
  for (const key of Object.keys(input)) {
    if (!(key in template.params)) {
      throw new StudioError(
        "UNKNOWN_PARAM",
        `Unknown parameter "${key}" for template "${template.id}".${
          validKeys.length > 0 ? ` Valid parameters: ${validKeys.join(", ")}.` : " This template takes no parameters."
        }`,
      );
    }
  }

  const resolved: Record<string, ParamValue> = {};
  for (const [key, def] of Object.entries(template.params)) {
    const value = input[key] ?? def.default;
    if (def.type === "number") {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw new StudioError("INVALID_PARAMS", `Parameter "${key}" must be a number.`);
      }
      const min = def.min ?? -Infinity;
      const max = def.max ?? Infinity;
      if (value < min || value > max) {
        throw new StudioError(
          "INVALID_PARAMS",
          `Parameter "${key}" must be between ${min} and ${max} (received ${value}).`,
        );
      }
      resolved[key] = value;
    } else if (def.type === "boolean") {
      if (typeof value !== "boolean") {
        throw new StudioError("INVALID_PARAMS", `Parameter "${key}" must be true or false.`);
      }
      resolved[key] = value;
    } else {
      if (typeof value !== "string" || !def.options.includes(value)) {
        throw new StudioError(
          "INVALID_PARAMS",
          `Parameter "${key}" must be one of: ${def.options.join(", ")}.`,
        );
      }
      resolved[key] = value;
    }
  }
  return resolved;
}
