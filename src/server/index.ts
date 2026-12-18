#!/usr/bin/env node
import os from "node:os";
import path from "node:path";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createStudioServer, SERVER_NAME, SERVER_VERSION } from "./app.js";
import { MotionStore } from "./store.js";
import { uiHtmlLoader } from "./ui.js";

interface CliOptions {
  dataDir?: string;
  outputDir?: string;
  help?: boolean;
  version?: boolean;
}

const USAGE = `Lottie Studio MCP server

Usage:
  lottie-studio-mcp [--stdio] [--data-dir <dir>] [--output-dir <dir>]

Options:
  --data-dir <dir>     Where motion documents are stored (env LOTTIE_STUDIO_DATA_DIR).
                       Default: ~/.lottie-studio
  --output-dir <dir>   Where export_motion writes Lottie/React files
                       (env LOTTIE_STUDIO_OUTPUT_DIR). Default: ./lottie-exports
  --version            Print the server version.
  --help               Print this help.

Transport: stdio (configure the host to launch this command).
`;

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--version" || arg === "-v") {
      options.version = true;
    } else if (arg === "--stdio") {
      // Accepted for hosts that pass it explicitly; stdio is the only transport.
    } else if (arg === "--data-dir" || arg === "--output-dir") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error(`${arg} requires a directory argument.`);
      }
      index += 1;
      if (arg === "--data-dir") options.dataDir = value;
      else options.outputDir = value;
    } else {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }
  return options;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(USAGE);
    return;
  }
  if (args.version) {
    process.stdout.write(`${SERVER_VERSION}\n`);
    return;
  }

  const dataDir =
    args.dataDir ??
    process.env.LOTTIE_STUDIO_DATA_DIR ??
    path.join(os.homedir(), ".lottie-studio");
  const outputDir =
    args.outputDir ??
    process.env.LOTTIE_STUDIO_OUTPUT_DIR ??
    path.join(process.cwd(), "lottie-exports");

  const store = new MotionStore({ dataDir });
  const loadUiHtml = uiHtmlLoader();

  serveStdio(() => createStudioServer({ store, outputDir, loadUiHtml }), {
    onerror: (error) => {
      process.stderr.write(`[lottie-studio] ${error.stack ?? error.message}\n`);
    },
  });

  process.stderr.write(
    `[${SERVER_NAME}] ready on stdio. data=${store.dataDir} exports=${path.resolve(outputDir)}\n`,
  );
}

main().catch((error) => {
  process.stderr.write(`[lottie-studio] fatal: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
