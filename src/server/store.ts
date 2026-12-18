import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  changesAreEmpty,
  compileContent,
  createContent,
  StudioError,
  updateContent,
} from "../core/index.js";
import type {
  CreateMotionInput,
  LottieAnimation,
  MotionChanges,
  MotionSpec,
  QualityReport,
} from "../core/index.js";

export interface StoredMotion {
  spec: MotionSpec;
  lottie: LottieAnimation;
  quality: QualityReport;
}

export interface MotionStoreOptions {
  dataDir: string;
  now?: () => Date;
}

const MOTION_ID_RE = /^mot_[a-z0-9]{8}$/;

/**
 * File-backed (JSON per motion) store. One process owns the store, so plain
 * synchronous reads/writes keep updates atomic with respect to tool calls.
 */
export class MotionStore {
  readonly dataDir: string;
  readonly motionsDir: string;
  private readonly now: () => Date;
  private readonly motions = new Map<string, StoredMotion>();

  constructor(options: MotionStoreOptions) {
    this.dataDir = path.resolve(options.dataDir);
    this.motionsDir = path.join(this.dataDir, "motions");
    this.now = options.now ?? (() => new Date());
    mkdirSync(this.motionsDir, { recursive: true });
    this.loadAll();
  }

  private loadAll(): void {
    let entries: string[];
    try {
      entries = readdirSync(this.motionsDir);
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.endsWith(".json")) continue;
      const file = path.join(this.motionsDir, entry);
      try {
        const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<StoredMotion>;
        if (
          parsed &&
          parsed.spec &&
          typeof parsed.spec.id === "string" &&
          MOTION_ID_RE.test(parsed.spec.id) &&
          parsed.lottie &&
          parsed.quality
        ) {
          this.motions.set(parsed.spec.id, parsed as StoredMotion);
        } else {
          process.stderr.write(`[lottie-studio] Ignoring malformed motion file: ${file}\n`);
        }
      } catch (error) {
        process.stderr.write(
          `[lottie-studio] Ignoring unreadable motion file ${file}: ${String(error)}\n`,
        );
      }
    }
  }

  private fileFor(id: string): string {
    return path.join(this.motionsDir, `${id}.json`);
  }

  private nextId(): string {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const id = `mot_${randomBytes(4).toString("hex")}`;
      if (!this.motions.has(id) && !existsSync(this.fileFor(id))) return id;
    }
    throw new StudioError("INVALID_REQUEST", "Could not allocate a unique motion id.");
  }

  private persist(stored: StoredMotion): void {
    mkdirSync(this.motionsDir, { recursive: true });
    writeFileSync(this.fileFor(stored.spec.id), JSON.stringify(stored, null, 2), "utf8");
  }

  create(input: CreateMotionInput): StoredMotion {
    const content = createContent(input);
    const { lottie, quality } = compileContent(content);
    const timestamp = this.now().toISOString();
    const spec: MotionSpec = {
      ...content,
      id: this.nextId(),
      revision: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const stored: StoredMotion = { spec, lottie, quality };
    this.persist(stored);
    this.motions.set(spec.id, stored);
    return stored;
  }

  get(id: string): StoredMotion {
    if (!MOTION_ID_RE.test(id)) {
      throw new StudioError("UNKNOWN_MOTION", `"${id}" is not a valid motionId.`);
    }
    const stored = this.motions.get(id);
    if (!stored) {
      throw new StudioError(
        "UNKNOWN_MOTION",
        `No motion with id "${id}". It may not have been created in this data directory.`,
      );
    }
    return stored;
  }

  update(id: string, changes: MotionChanges): StoredMotion {
    if (changesAreEmpty(changes)) {
      throw new StudioError("INVALID_REQUEST", "Provide at least one field to change.");
    }
    const current = this.get(id);
    const content = updateContent(current.spec, changes);
    const { lottie, quality } = compileContent(content);
    const spec: MotionSpec = {
      ...current.spec,
      ...content,
      revision: current.spec.revision + 1,
      updatedAt: this.now().toISOString(),
    };
    const stored: StoredMotion = { spec, lottie, quality };
    this.persist(stored);
    this.motions.set(spec.id, stored);
    return stored;
  }

  list(): StoredMotion[] {
    return [...this.motions.values()].sort((a, b) =>
      b.spec.updatedAt.localeCompare(a.spec.updatedAt),
    );
  }
}
