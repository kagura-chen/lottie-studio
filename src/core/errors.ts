export type StudioErrorCode =
  | "INVALID_INPUT"
  | "UNKNOWN_TEMPLATE"
  | "UNKNOWN_MOTION"
  | "INVALID_PARAMS"
  | "UNKNOWN_PARAM"
  | "INVALID_COLOR"
  | "INVALID_BACKGROUND"
  | "INVALID_SIZE"
  | "INVALID_DURATION"
  | "INVALID_NAME"
  | "INVALID_REQUEST"
  | "EXPORT_FAILED"
  | "REVISION_CONFLICT";

/** A user-facing, expected error. Message text is safe to show to the model. */
export class StudioError extends Error {
  readonly code: StudioErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: StudioErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "StudioError";
    this.code = code;
    this.details = details;
  }
}
