import "./styles.css";
import lottie from "lottie-web/build/player/lottie_light";
import type { AnimationItem } from "lottie-web";
import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import type { McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import type {
  ParamValue,
  UIExportResult,
  UIMotion,
  UIParamDef,
  UISpec,
  UITemplate,
} from "./types.js";

function $<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

const elements = {
  name: $<HTMLHeadingElement>("motion-name"),
  revision: $<HTMLSpanElement>("revision"),
  fullscreen: $<HTMLButtonElement>("fullscreen-btn"),
  error: $<HTMLDivElement>("error-banner"),
  updateBanner: $<HTMLDivElement>("update-banner"),
  updateBannerText: $<HTMLSpanElement>("update-banner-text"),
  reloadBtn: $<HTMLButtonElement>("reload-btn"),
  stage: $<HTMLDivElement>("stage"),
  lottie: $<HTMLDivElement>("lottie"),
  placeholder: $<HTMLDivElement>("stage-placeholder"),
  play: $<HTMLButtonElement>("play-btn"),
  restart: $<HTMLButtonElement>("restart-btn"),
  scrubber: $<HTMLInputElement>("scrubber"),
  time: $<HTMLSpanElement>("time"),
  stageBg: $<HTMLDivElement>("stage-bg"),
  speed: $<HTMLDivElement>("speed"),
  chips: $<HTMLDivElement>("quality-chips"),
  warnings: $<HTMLDivElement>("warnings"),
  templateSelect: $<HTMLSelectElement>("template-select"),
  templateHint: $<HTMLParagraphElement>("template-hint"),
  dirtyBadge: $<HTMLSpanElement>("dirty-badge"),
  colorPrimary: $<HTMLInputElement>("color-primary"),
  colorSecondary: $<HTMLInputElement>("color-secondary"),
  colorAccent: $<HTMLInputElement>("color-accent"),
  duration: $<HTMLInputElement>("duration"),
  durationValue: $<HTMLOutputElement>("duration-value"),
  sizeSelect: $<HTMLSelectElement>("size-select"),
  easingSelect: $<HTMLSelectElement>("easing-select"),
  backgroundSelect: $<HTMLSelectElement>("background-select"),
  bgCustomField: $<HTMLLabelElement>("bg-custom-field"),
  bgCustom: $<HTMLInputElement>("bg-custom"),
  loop: $<HTMLInputElement>("loop"),
  params: $<HTMLDivElement>("params"),
  apply: $<HTMLButtonElement>("apply-btn"),
  reset: $<HTMLButtonElement>("reset-btn"),
  syncNote: $<HTMLParagraphElement>("sync-note"),
  exportBtn: $<HTMLButtonElement>("export-btn"),
  insertBtn: $<HTMLButtonElement>("insert-btn"),
  exportStatus: $<HTMLSpanElement>("export-status"),
  exportResult: $<HTMLDivElement>("export-result"),
  exportFiles: $<HTMLUListElement>("export-files"),
  codeDetails: $<HTMLDetailsElement>("code-details"),
  codeFilename: $<HTMLSpanElement>("code-filename"),
  codeBlock: $<HTMLElement>("code-block"),
  copyBtn: $<HTMLButtonElement>("copy-btn"),
  toast: $<HTMLDivElement>("toast"),
  loading: $<HTMLDivElement>("loading"),
  loadingText: $<HTMLSpanElement>("loading-text"),
};

const app = new App(
  { name: "Lottie Studio", version: "0.1.0" },
  { availableDisplayModes: ["inline", "fullscreen"] },
  { autoResize: true },
);

interface AppState {
  motion: UIMotion | null;
  draft: UISpec | null;
  templates: UITemplate[];
  templateMap: Map<string, UITemplate>;
  speed: number;
  stageBg: "checker" | "light" | "dark";
  playing: boolean;
  scrubbing: boolean;
  resumeAfterScrub: boolean;
  reducedMotion: boolean;
  displayMode: string;
  fullscreenAvailable: boolean;
  busy: boolean;
  exportResult: UIExportResult | null;
  seenRevision: number;
  loadToken: number;
  toastTimer: number | undefined;
}

const state: AppState = {
  motion: null,
  draft: null,
  templates: [],
  templateMap: new Map(),
  speed: 1,
  stageBg: "checker",
  playing: false,
  scrubbing: false,
  resumeAfterScrub: false,
  reducedMotion:
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  displayMode: "inline",
  fullscreenAvailable: false,
  busy: false,
  exportResult: null,
  seenRevision: 0,
  loadToken: 0,
  toastTimer: undefined,
};

let animation: AnimationItem | null = null;
let pollToken = 0;

function cloneSpec(spec: UISpec): UISpec {
  return {
    ...spec,
    size: { ...spec.size },
    colors: { ...spec.colors },
    params: { ...spec.params },
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function resultText(result: { content?: unknown }): string {
  if (!Array.isArray(result.content)) return "";
  return result.content
    .filter((block): block is { type: string; text?: string } => {
      return typeof block === "object" && block !== null && "type" in block;
    })
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");
}

interface ToolErrorInfo {
  code?: string;
  message: string;
  details?: Record<string, unknown>;
}

function errorInfo(result: {
  content?: unknown;
  structuredContent?: unknown;
  isError?: boolean;
}): ToolErrorInfo {
  const structured =
    result.structuredContent && typeof result.structuredContent === "object"
      ? (result.structuredContent as Record<string, unknown>)
      : undefined;
  const error =
    structured && typeof structured === "object"
      ? (structured.error as Record<string, unknown> | undefined)
      : undefined;
  if (error && typeof error === "object") {
    const code = typeof error.code === "string" ? error.code : undefined;
    const message =
      typeof error.message === "string" && error.message.trim()
        ? error.message
        : resultText(result);
    const details =
      error.details && typeof error.details === "object"
        ? (error.details as Record<string, unknown>)
        : undefined;
    return { code, message: message || "The tool returned an error.", details };
  }
  return { message: resultText(result) || "The tool returned an error." };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function showUpdateBanner(message: string): void {
  elements.updateBannerText.textContent = message;
  elements.updateBanner.hidden = false;
}

function hideUpdateBanner(): void {
  elements.updateBanner.hidden = true;
  elements.updateBannerText.textContent = "";
}

function handleActionError(result: {
  content?: unknown;
  structuredContent?: unknown;
  isError?: boolean;
}): void {
  const info = errorInfo(result);
  if (info.code === "REVISION_CONFLICT") {
    const currentRevision =
      typeof info.details?.currentRevision === "number"
        ? info.details.currentRevision
        : (state.motion?.spec.revision ?? 0);
    state.seenRevision = Math.max(state.seenRevision, currentRevision);
    showUpdateBanner(
      `This motion changed on the server (rev ${currentRevision}). Reload to see the latest version before applying your edits.`,
    );
    toast("The motion changed on the server");
    return;
  }
  showError(info.message);
}

function showError(message?: string): void {
  if (!message) {
    elements.error.hidden = true;
    elements.error.textContent = "";
    return;
  }
  elements.error.hidden = false;
  elements.error.textContent = message;
}

function toast(message: string): void {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  if (state.toastTimer !== undefined) window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove("is-visible");
  }, 2600);
}

function setLoading(visible: boolean, text?: string): void {
  elements.loading.hidden = !visible;
  if (text) elements.loadingText.textContent = text;
}

function formatNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function formatDuration(value: number): string {
  return `${formatNumber(value)}s`;
}

function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function applyHostContext(context: McpUiHostContext | null): void {
  if (!context) return;
  if (context.theme) applyDocumentTheme(context.theme);
  if (context.styles?.variables) applyHostStyleVariables(context.styles.variables);
  if (context.styles?.css?.fonts) applyHostFonts(context.styles.css.fonts);
  if (context.displayMode) state.displayMode = context.displayMode;
  if (Array.isArray(context.availableDisplayModes)) {
    state.fullscreenAvailable = context.availableDisplayModes.includes("fullscreen");
  }
  updateFullscreenButton();
}

function updateFullscreenButton(): void {
  elements.fullscreen.hidden = !state.fullscreenAvailable;
  const isFullscreen = state.displayMode === "fullscreen";
  elements.fullscreen.textContent = isFullscreen ? "⤡" : "⤢";
  elements.fullscreen.setAttribute("aria-label", isFullscreen ? "Exit fullscreen" : "Enter fullscreen");
  elements.fullscreen.title = isFullscreen ? "Exit fullscreen" : "Enter fullscreen";
}

function updatePlayButton(): void {
  elements.play.textContent = state.playing ? "⏸" : "▶";
  elements.play.setAttribute("aria-label", state.playing ? "Pause" : "Play");
}

function destroyAnimation(): void {
  if (animation) {
    animation.removeEventListener("enterFrame", onEnterFrame);
    animation.destroy();
    animation = null;
  }
  elements.lottie.replaceChildren();
}

function onEnterFrame(): void {
  if (!animation) return;
  if (!state.scrubbing) updateTransport();
}

function updateTransport(): void {
  if (!animation) {
    elements.scrubber.value = "0";
    elements.time.textContent = "0.00s";
    return;
  }
  const lastFrame = Math.max(0, animation.totalFrames - 1);
  elements.scrubber.max = String(lastFrame);
  if (!state.scrubbing) {
    elements.scrubber.value = String(Math.min(lastFrame, Math.max(0, animation.currentFrame)));
    const fps = state.motion?.spec.fps ?? 30;
    elements.time.textContent = `${(animation.currentFrame / fps).toFixed(2)}s`;
  }
}

function mountAnimation(): void {
  destroyAnimation();
  const motion = state.motion;
  if (!motion) {
    elements.placeholder.hidden = false;
    elements.placeholder.textContent = "Waiting for a motion from the agent…";
    return;
  }
  elements.placeholder.hidden = true;
  const data = JSON.parse(JSON.stringify(motion.lottie)) as Record<string, unknown>;
  try {
    animation = lottie.loadAnimation({
      container: elements.lottie,
      renderer: "svg",
      loop: motion.spec.loop,
      autoplay: false,
      animationData: data,
    });
  } catch (error) {
    showError(`Could not render the animation preview: ${errorMessage(error)}`);
    elements.placeholder.hidden = false;
    elements.placeholder.textContent = "Preview failed to render.";
    return;
  }
  animation.addEventListener("enterFrame", onEnterFrame);
  animation.addEventListener("complete", () => {
    state.playing = false;
    updatePlayButton();
    updateTransport();
  });
  animation.setSpeed(state.speed);
  if (state.reducedMotion) {
    animation.goToAndStop(Math.max(0, animation.totalFrames - 1), true);
    state.playing = false;
  } else {
    animation.goToAndPlay(0, true);
    state.playing = true;
  }
  elements.lottie.setAttribute("aria-label", `${motion.spec.name} animation preview`);
  updatePlayButton();
  updateTransport();
}

function renderHeader(): void {
  const spec = state.draft ?? state.motion?.spec;
  if (!spec) {
    elements.name.textContent = "Preparing preview…";
    elements.revision.hidden = true;
    return;
  }
  elements.name.textContent = spec.name;
  elements.name.title = spec.name;
  if (state.motion) {
    elements.revision.hidden = false;
    elements.revision.textContent = `rev ${state.motion.spec.revision}`;
  }
}

function renderStage(): void {
  const motion = state.motion;
  if (!motion) {
    elements.placeholder.hidden = false;
    elements.placeholder.textContent = "Waiting for a motion from the agent…";
    return;
  }
  elements.stage.style.setProperty(
    "--stage-ratio",
    `${motion.spec.size.width} / ${motion.spec.size.height}`,
  );
  elements.stage.className = `stage bg-${state.stageBg}`;
  mountAnimation();
}

function addChip(label: string, value: string): void {
  const chip = createEl("span", "chip");
  chip.append(createEl("span", undefined, `${label} `), createEl("strong", undefined, value));
  elements.chips.append(chip);
}

function renderQuality(): void {
  elements.chips.replaceChildren();
  elements.warnings.replaceChildren();
  const motion = state.motion;
  if (!motion) {
    elements.warnings.hidden = true;
    return;
  }
  const quality = motion.quality;
  addChip("File", `${quality.sizeKb} KB`);
  addChip("Length", formatDuration(quality.durationSec));
  addChip("FPS", String(quality.fps));
  addChip("Frames", String(quality.frames));
  addChip("Layers", String(quality.layerCount));
  addChip("Shapes", String(quality.shapeCount));

  const warnings = [...quality.warnings];
  if (state.reducedMotion) {
    warnings.unshift({
      code: "reduced-motion",
      severity: "info",
      message: "Reduced motion is on: showing the final frame until you press play.",
    });
  }
  elements.warnings.hidden = warnings.length === 0;
  for (const warning of warnings) {
    const node = createEl(
      "div",
      `warning${warning.severity === "info" ? " info" : ""}`,
      warning.message,
    );
    elements.warnings.append(node);
  }
}

function renderTemplateOptions(): void {
  const draft = state.draft;
  elements.templateSelect.replaceChildren();
  if (!draft) return;
  for (const template of state.templates) {
    const option = createEl("option", undefined, `${template.name} — ${template.tagline}`);
    option.value = template.id;
    elements.templateSelect.append(option);
  }
  elements.templateSelect.value = draft.templateId;
  const template = state.templateMap.get(draft.templateId);
  elements.templateHint.textContent = template
    ? `${template.useWhen} ${template.tagline}`
    : "";
}

function paramNumberLabel(value: number): string {
  return formatNumber(value);
}

function renderParams(): void {
  elements.params.replaceChildren();
  const draft = state.draft;
  if (!draft) return;
  const template = state.templateMap.get(draft.templateId);
  if (!template || template.params.length === 0) {
    elements.params.append(createEl("p", "hint", "This template has no extra options."));
    return;
  }
  for (const def of template.params) {
    const current = draft.params[def.key] ?? def.default;
    if (def.type === "boolean") {
      const label = createEl("label", "check");
      const input = createEl("input");
      input.type = "checkbox";
      input.checked = Boolean(current);
      input.addEventListener("change", () => {
        draft.params[def.key] = input.checked;
        updateActionState();
      });
      label.append(input, createEl("span", undefined, def.label));
      elements.params.append(label);
    } else if (def.type === "enum") {
      const field = createEl("label", "field");
      const caption = createEl("span", undefined, def.label);
      const select = createEl("select");
      for (const option of def.options ?? []) {
        const node = createEl("option", undefined, option);
        node.value = option;
        select.append(node);
      }
      select.value = String(current);
      select.addEventListener("change", () => {
        draft.params[def.key] = select.value;
        updateActionState();
      });
      field.append(caption, select);
      elements.params.append(field);
    } else {
      const field = createEl("label", "field");
      const caption = createEl("span");
      const output = createEl("output", undefined, paramNumberLabel(Number(current)));
      caption.append(createEl("span", undefined, def.label), output);
      const input = createEl("input");
      input.type = "range";
      input.min = String(def.min ?? 0);
      input.max = String(def.max ?? 100);
      input.step = String(def.step ?? 1);
      input.value = String(current);
      input.addEventListener("input", () => {
        const value = Number(input.value);
        draft.params[def.key] = value;
        output.textContent = paramNumberLabel(value);
        updateActionState();
      });
      field.append(caption, input);
      elements.params.append(field);
    }
    if (def.description) {
      elements.params.append(createEl("p", "param-hint", def.description));
    }
  }
}

function renderControls(): void {
  const draft = state.draft;
  if (!draft) return;
  renderTemplateOptions();
  elements.colorPrimary.value = draft.colors.primary;
  elements.colorSecondary.value = draft.colors.secondary;
  elements.colorAccent.value = draft.colors.accent;
  elements.duration.max = String(Math.max(4, draft.durationSec));
  elements.duration.value = String(draft.durationSec);
  elements.durationValue.textContent = formatDuration(draft.durationSec);
  elements.easingSelect.value = draft.easing;
  elements.loop.checked = draft.loop;

  const sizes = [128, 256, 512, 768, 1024];
  elements.sizeSelect.replaceChildren();
  for (const size of sizes) {
    const option = createEl("option", undefined, `${size} × ${size}`);
    option.value = `${size}x${size}`;
    elements.sizeSelect.append(option);
  }
  const currentSize = `${draft.size.width}x${draft.size.height}`;
  if (!sizes.some((size) => `${size}x${size}` === currentSize)) {
    const option = createEl("option", undefined, `${draft.size.width} × ${draft.size.height} (custom)`);
    option.value = currentSize;
    elements.sizeSelect.append(option);
  }
  elements.sizeSelect.value = currentSize;

  const presets = ["transparent", "#ffffff", "#0f172a"];
  if (presets.includes(draft.background)) {
    elements.backgroundSelect.value = draft.background;
    elements.bgCustomField.hidden = true;
  } else {
    elements.backgroundSelect.value = "custom";
    elements.bgCustomField.hidden = false;
    elements.bgCustom.value = draft.background;
  }
  renderParams();
}

function computeChanges(): Record<string, unknown> {
  const server = state.motion?.spec;
  const draft = state.draft;
  if (!server || !draft) return {};
  const changes: Record<string, unknown> = {};
  const templateChanged = draft.templateId !== server.templateId;
  if (templateChanged) {
    changes.templateId = draft.templateId;
    changes.params = { ...draft.params };
    changes.loop = draft.loop;
    if (draft.name !== server.name) changes.name = draft.name;
  } else {
    const paramChanges: Record<string, ParamValue> = {};
    for (const [key, value] of Object.entries(draft.params)) {
      if (server.params[key] !== value) paramChanges[key] = value;
    }
    if (Object.keys(paramChanges).length > 0) changes.params = paramChanges;
    if (draft.loop !== server.loop) changes.loop = draft.loop;
  }
  if (draft.durationSec !== server.durationSec) changes.durationSec = draft.durationSec;
  if (draft.background !== server.background) changes.background = draft.background;
  if (draft.easing !== server.easing) changes.easing = draft.easing;
  if (
    draft.size.width !== server.size.width ||
    draft.size.height !== server.size.height
  ) {
    changes.size = { ...draft.size };
  }
  const colorChanges: Record<string, string> = {};
  for (const key of ["primary", "secondary", "accent"] as const) {
    if (draft.colors[key] !== server.colors[key]) colorChanges[key] = draft.colors[key];
  }
  if (Object.keys(colorChanges).length > 0) changes.colors = colorChanges;
  return changes;
}

function updateActionState(): void {
  const dirty = Object.keys(computeChanges()).length > 0;
  elements.dirtyBadge.hidden = !dirty;
  elements.apply.disabled = !dirty || state.busy;
  elements.reset.disabled = !dirty || state.busy;
  elements.templateSelect.disabled = state.busy;
  elements.exportBtn.disabled = !state.motion || state.busy || dirty;
  elements.insertBtn.disabled = !state.motion || state.busy || dirty;
  elements.exportBtn.title = dirty ? "Update the preview before exporting" : "";
  elements.insertBtn.title = dirty ? "Update the preview before sending to the agent" : "";
}

function renderExportResult(): void {
  const result = state.exportResult;
  if (!result) {
    elements.exportResult.hidden = true;
    elements.exportStatus.textContent = "";
    return;
  }
  elements.exportResult.hidden = false;
  elements.exportFiles.replaceChildren();
  for (const file of result.files) {
    const item = createEl("li", undefined, file.path);
    item.title = `${file.path} (${file.bytes} bytes)`;
    elements.exportFiles.append(item);
  }
  if (result.code) {
    elements.codeFilename.textContent = result.code.fileName;
    elements.codeBlock.textContent = result.code.content;
    elements.copyBtn.hidden = false;
  } else {
    elements.codeFilename.textContent = "";
    elements.codeBlock.textContent = "";
    elements.copyBtn.hidden = true;
  }
  elements.exportStatus.textContent = result.files
    .map((file) => file.relativePath)
    .join(", ");
  elements.exportStatus.title = result.files.map((file) => file.path).join("\n");
}

function renderAll(): void {
  renderHeader();
  renderStage();
  renderQuality();
  renderControls();
  renderExportResult();
  updateActionState();
}

async function ensureTemplates(): Promise<void> {
  if (state.templates.length > 0) return;
  const result = await app.callServerTool({
    name: "list_motion_templates",
    arguments: {},
  });
  if (result.isError) {
    throw new Error(resultText(result) || "Could not load templates.");
  }
  const payload = result.structuredContent as unknown as {
    templates?: UITemplate[];
  };
  if (!payload?.templates || payload.templates.length === 0) {
    throw new Error("The server returned no templates.");
  }
  state.templates = payload.templates;
  state.templateMap = new Map(payload.templates.map((template) => [template.id, template]));
}

async function loadMotion(motionId: string): Promise<boolean> {
  const token = ++state.loadToken;
  setLoading(true, "Loading preview…");
  try {
    const templatesPromise = ensureTemplates();
    const result = await app.callServerTool({
      name: "get_motion",
      arguments: { motionId },
    });
    await templatesPromise;
    if (result.isError) {
      throw new Error(errorInfo(result).message);
    }
    const payload = result.structuredContent as unknown as {
      motion?: UIMotion;
    };
    if (!payload?.motion) {
      throw new Error("The server returned no motion data.");
    }
    if (token !== state.loadToken) return false;
    state.motion = payload.motion;
    state.draft = cloneSpec(payload.motion.spec);
    state.seenRevision = payload.motion.spec.revision;
    state.exportResult = null;
    state.playing = false;
    state.scrubbing = false;
    hideUpdateBanner();
    showError();
    renderAll();
    persistViewState(motionId);
    void startLiveSync(motionId);
    return true;
  } catch (error) {
    if (token === state.loadToken) showError(errorMessage(error));
    return false;
  } finally {
    if (token === state.loadToken) setLoading(false);
  }
}

function persistViewState(motionId: string): void {
  try {
    const capability = app.getHostCapabilities()?.viewState;
    if (!capability || capability.readOnly) return;
    void app.setViewState({ version: 1, motionId }).catch(() => {});
  } catch {
    // View-state persistence is optional; the host may not support it.
  }
}

function stopLiveSync(): void {
  pollToken += 1;
}

/**
 * Keep the open preview in sync with model-initiated updates. This mirrors
 * the long-poll loop Atlas uses for its board view, scoped to one motion.
 */
async function startLiveSync(motionId: string): Promise<void> {
  const token = ++pollToken;
  while (token === pollToken) {
    if (!state.motion || state.motion.spec.id !== motionId) return;
    const afterRevision = state.seenRevision;
    let result: Awaited<ReturnType<typeof app.callServerTool>>;
    try {
      result = await app.callServerTool({
        name: "wait_motion_events",
        arguments: { motionId, afterRevision, timeoutMs: 20000 },
      });
    } catch {
      if (token !== pollToken) return;
      await delay(2000);
      continue;
    }
    if (token !== pollToken) return;
    if (result.isError) {
      await delay(2000);
      continue;
    }
    const payload = result.structuredContent as unknown as {
      revision?: unknown;
      changed?: unknown;
    };
    const revision = typeof payload?.revision === "number" ? payload.revision : afterRevision;
    if (payload?.changed === true && revision > state.seenRevision) {
      if (state.busy) {
        await delay(250);
        continue;
      }
      state.seenRevision = revision;
      const dirty = Object.keys(computeChanges()).length > 0;
      if (!dirty) {
        const loaded = await loadMotion(motionId);
        if (loaded || token !== pollToken) return;
        await delay(2000);
      } else {
        showUpdateBanner(
          `The agent updated this motion (rev ${revision}). You have unsaved changes; reload to see the latest version.`,
        );
      }
    }
  }
}

async function notifyModel(changes: Record<string, unknown>): Promise<void> {
  const motion = state.motion;
  if (!motion) return;
  const spec = motion.spec;
  const text = `The user tuned the Lottie motion "${spec.name}" (motionId ${spec.id}) directly in the preview. Applied changes: ${JSON.stringify(changes)}.\nCurrent state: template ${spec.templateId}, ${spec.durationSec}s, ${spec.size.width}x${spec.size.height}, background ${spec.background}, loop ${spec.loop ? "on" : "off"}, colors primary ${spec.colors.primary} secondary ${spec.colors.secondary} accent ${spec.colors.accent}, params ${JSON.stringify(spec.params)}, revision ${spec.revision}.`;
  try {
    await app.updateModelContext({
      content: [{ type: "text", text }],
      structuredContent: {
        motionId: spec.id,
        revision: spec.revision,
        changes,
        spec: {
          name: spec.name,
          templateId: spec.templateId,
          durationSec: spec.durationSec,
          size: spec.size,
          background: spec.background,
          colors: spec.colors,
          easing: spec.easing,
          loop: spec.loop,
          params: spec.params,
        },
      },
    });
    elements.syncNote.textContent = "Changes are synced to the agent.";
  } catch {
    elements.syncNote.textContent =
      "Preview updated. The agent may not see these tweaks until you tell it.";
  }
}

async function applyDraft(): Promise<void> {
  const motion = state.motion;
  if (!motion || state.busy) return;
  const changes = computeChanges();
  if (Object.keys(changes).length === 0) {
    toast("No changes to apply");
    return;
  }
  state.busy = true;
  setLoading(true, "Updating preview…");
  updateActionState();
  showError();
  try {
    const result = await app.callServerTool({
      name: "update_motion",
      arguments: {
        motionId: motion.spec.id,
        changes,
        expectedRevision: motion.spec.revision,
      },
    });
    if (result.isError) {
      handleActionError(result);
      return;
    }
    const loaded = await loadMotion(motion.spec.id);
    if (!loaded) {
      toast("The update ran, but the preview could not be reloaded");
      return;
    }
    await notifyModel(changes);
    toast("Preview updated");
  } catch (error) {
    showError(errorMessage(error));
    toast("Could not update the preview");
  } finally {
    state.busy = false;
    setLoading(false);
    updateActionState();
  }
}

function resetDraft(): void {
  if (!state.motion) return;
  if (state.seenRevision > state.motion.spec.revision) {
    void loadMotion(state.motion.spec.id);
    return;
  }
  state.draft = cloneSpec(state.motion.spec);
  hideUpdateBanner();
  renderHeader();
  renderControls();
  updateActionState();
  elements.syncNote.textContent = "";
}

function reloadLatest(): void {
  if (!state.motion) return;
  void loadMotion(state.motion.spec.id);
}

function shutdown(): void {
  stopLiveSync();
  destroyAnimation();
}

async function runExport(): Promise<UIExportResult | null> {
  const motion = state.motion;
  if (!motion || state.busy) return null;
  state.busy = true;
  setLoading(true, "Exporting files…");
  updateActionState();
  showError();
  try {
    const result = await app.callServerTool({
      name: "export_motion",
      arguments: { motionId: motion.spec.id, format: "react" },
    });
    if (result.isError) {
      throw new Error(errorInfo(result).message);
    }
    const payload = result.structuredContent as unknown as UIExportResult;
    if (!payload?.files) throw new Error("Export returned no files.");
    state.exportResult = payload;
    renderExportResult();
    toast("Exported Lottie JSON and React component");
    return payload;
  } catch (error) {
    showError(errorMessage(error));
    toast("Export failed");
    return null;
  } finally {
    state.busy = false;
    setLoading(false);
    updateActionState();
  }
}

async function insertIntoProject(): Promise<void> {
  const motion = state.motion;
  if (!motion || state.busy) return;
  if (Object.keys(computeChanges()).length > 0) {
    toast("Update the preview before sending to the agent");
    return;
  }
  const exported = state.exportResult ?? (await runExport());
  if (!exported) return;
  const spec = motion.spec;
  const files = exported.files.map((file) => `- ${file.path}`).join("\n");
  const message = `Please integrate the Lottie motion "${spec.name}" (motionId ${spec.id}) into my project. I exported it with Lottie Studio:\n${files}\nUse the React component ${exported.componentName} from the .tsx file with the .json animation data, and match the project's existing conventions. Ask me where it should go if that is not obvious.`;
  try {
    const result = await app.sendMessage({
      role: "user",
      content: [{ type: "text", text: message }],
    });
    if (result.isError) {
      toast("The host declined to send the message");
    } else {
      toast("Sent to the agent");
    }
  } catch (error) {
    showError(`Could not message the agent: ${errorMessage(error)}`);
  }
}

async function copyCode(): Promise<void> {
  const code = state.exportResult?.code?.content;
  if (!code) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(code);
    } else {
      throw new Error("Clipboard API unavailable");
    }
    toast("Copied component code");
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = code;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      toast(ok ? "Copied component code" : "Could not copy code");
    } catch {
      toast("Could not copy code");
    }
  }
}

function togglePlay(): void {
  if (!animation) return;
  if (state.playing) {
    animation.pause();
    state.playing = false;
  } else {
    if (animation.currentFrame >= animation.totalFrames - 1) {
      animation.goToAndPlay(0, true);
    } else {
      animation.play();
    }
    state.playing = true;
  }
  updatePlayButton();
}

function restart(): void {
  if (!animation) return;
  animation.goToAndPlay(0, true);
  state.playing = true;
  updatePlayButton();
}

function beginScrub(): void {
  if (!animation || state.scrubbing) return;
  state.scrubbing = true;
  state.resumeAfterScrub = state.playing;
  if (state.playing) {
    animation.pause();
    state.playing = false;
    updatePlayButton();
  }
}

function scrubTo(value: number): void {
  if (!animation) return;
  if (!state.scrubbing) beginScrub();
  animation.goToAndStop(value, true);
  const fps = state.motion?.spec.fps ?? 30;
  elements.time.textContent = `${(value / fps).toFixed(2)}s`;
}

function endScrub(): void {
  if (!state.scrubbing) return;
  state.scrubbing = false;
  if (state.resumeAfterScrub && animation) {
    animation.play();
    state.playing = true;
    updatePlayButton();
  }
  state.resumeAfterScrub = false;
}

function setStageBg(next: "checker" | "light" | "dark"): void {
  state.stageBg = next;
  elements.stage.className = `stage bg-${next}`;
  for (const button of elements.stageBg.querySelectorAll<HTMLButtonElement>("button")) {
    button.classList.toggle("is-active", button.dataset.bg === next);
  }
}

function setSpeed(next: number): void {
  state.speed = next;
  animation?.setSpeed(next);
  for (const button of elements.speed.querySelectorAll<HTMLButtonElement>("button")) {
    button.classList.toggle("is-active", Number(button.dataset.speed) === next);
  }
}

function handleTemplateChange(): void {
  const draft = state.draft;
  if (!draft) return;
  const oldTemplate = state.templateMap.get(draft.templateId);
  const newTemplate = state.templateMap.get(elements.templateSelect.value);
  if (!newTemplate || oldTemplate?.id === newTemplate.id) return;
  draft.templateId = newTemplate.id;
  if (draft.name === oldTemplate?.name) draft.name = newTemplate.name;
  const params: Record<string, ParamValue> = {};
  for (const def of newTemplate.params) params[def.key] = def.default;
  draft.params = params;
  draft.loop = newTemplate.defaultLoop;
  renderHeader();
  renderControls();
  updateActionState();
}

function setColor(key: "primary" | "secondary" | "accent", value: string): void {
  if (!state.draft) return;
  state.draft.colors[key] = value;
  updateActionState();
}

function handleSizeChange(): void {
  const draft = state.draft;
  if (!draft) return;
  const match = /^(\d+)x(\d+)$/.exec(elements.sizeSelect.value);
  if (!match) return;
  draft.size = { width: Number(match[1]), height: Number(match[2]) };
  updateActionState();
}

function handleBackgroundChange(): void {
  const draft = state.draft;
  if (!draft) return;
  const value = elements.backgroundSelect.value;
  if (value === "custom") {
    elements.bgCustomField.hidden = false;
    draft.background = elements.bgCustom.value;
  } else {
    elements.bgCustomField.hidden = true;
    draft.background = value;
  }
  updateActionState();
}

function wireEvents(): void {
  elements.play.addEventListener("click", togglePlay);
  elements.restart.addEventListener("click", restart);
  elements.scrubber.addEventListener("pointerdown", beginScrub);
  elements.scrubber.addEventListener("input", () => {
    scrubTo(Number(elements.scrubber.value));
  });
  elements.scrubber.addEventListener("change", endScrub);
  elements.scrubber.addEventListener("blur", endScrub);
  elements.stageBg.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>("button");
    const bg = target?.dataset.bg;
    if (bg === "checker" || bg === "light" || bg === "dark") setStageBg(bg);
  });
  elements.speed.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>("button");
    const speed = Number(target?.dataset.speed);
    if (speed === 0.5 || speed === 1 || speed === 2) setSpeed(speed);
  });
  elements.templateSelect.addEventListener("change", handleTemplateChange);
  elements.colorPrimary.addEventListener("input", () =>
    setColor("primary", elements.colorPrimary.value),
  );
  elements.colorSecondary.addEventListener("input", () =>
    setColor("secondary", elements.colorSecondary.value),
  );
  elements.colorAccent.addEventListener("input", () =>
    setColor("accent", elements.colorAccent.value),
  );
  elements.duration.addEventListener("input", () => {
    if (!state.draft) return;
    const value = Number(elements.duration.value);
    state.draft.durationSec = value;
    elements.durationValue.textContent = formatDuration(value);
    updateActionState();
  });
  elements.sizeSelect.addEventListener("change", handleSizeChange);
  elements.easingSelect.addEventListener("change", () => {
    if (!state.draft) return;
    state.draft.easing = elements.easingSelect.value;
    updateActionState();
  });
  elements.backgroundSelect.addEventListener("change", handleBackgroundChange);
  elements.bgCustom.addEventListener("input", () => {
    if (!state.draft) return;
    state.draft.background = elements.bgCustom.value;
    updateActionState();
  });
  elements.loop.addEventListener("change", () => {
    if (!state.draft) return;
    state.draft.loop = elements.loop.checked;
    updateActionState();
  });
  elements.apply.addEventListener("click", () => {
    void applyDraft();
  });
  elements.reset.addEventListener("click", resetDraft);
  elements.reloadBtn.addEventListener("click", reloadLatest);
  elements.exportBtn.addEventListener("click", () => {
    void runExport();
  });
  elements.insertBtn.addEventListener("click", () => {
    void insertIntoProject();
  });
  elements.copyBtn.addEventListener("click", () => {
    void copyCode();
  });
  elements.fullscreen.addEventListener("click", async () => {
    const target = state.displayMode === "fullscreen" ? "inline" : "fullscreen";
    try {
      const result = await app.requestDisplayMode({ mode: target });
      state.displayMode = result.mode ?? target;
      updateFullscreenButton();
    } catch {
      toast("The host declined the display mode change");
    }
  });
  window.addEventListener("pagehide", shutdown);
}

function handleToolResult(params: {
  isError?: boolean;
  content?: unknown;
  structuredContent?: Record<string, unknown>;
  [key: string]: unknown;
}): void {
  if (params.isError) {
    showError(errorInfo(params).message);
    setLoading(false);
    return;
  }
  const motionId = params.structuredContent?.motionId;
  if (typeof motionId === "string") {
    void loadMotion(motionId);
  }
}

async function connect(): Promise<void> {
  try {
    await app.connect();
    applyHostContext(app.getHostContext() ?? null);
    updateFullscreenButton();
    const saved = app.getHostContext()?.viewState;
    if (saved && typeof saved === "object" && !state.motion) {
      const record = saved as Record<string, unknown>;
      if (typeof record.motionId === "string" && record.motionId.length > 0) {
        void loadMotion(record.motionId);
      }
    }
  } catch (error) {
    showError(
      `This preview needs an MCP Apps host. ${errorMessage(error)}`,
    );
    elements.placeholder.textContent = "No host connection";
  }
}

app.addEventListener("toolresult", (params) => {
  handleToolResult(params as unknown as Parameters<typeof handleToolResult>[0]);
});
app.addEventListener("hostcontextchanged", () => {
  applyHostContext(app.getHostContext() ?? null);
});

app.onteardown = async () => {
  shutdown();
  return {};
};

wireEvents();
setStageBg("checker");
updateFullscreenButton();
updatePlayButton();
updateTransport();
void connect();
