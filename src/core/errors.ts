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
  | "EXPORT_FAILED";

/** A user-facing, expected error. Message text is safe to show to the model. */
export class StudioError extends Error {
  readonly code: StudioErrorCode;

  constructor(code: StudioErrorCode, message: string) {
    super(message);
    this.name = "StudioError";
    this.code = code;
  }
}
