import { execFile, spawn } from "child_process";
import { promisify } from "util";
import { writeFile, mkdir, mkdtemp, rm, copyFile, stat } from "fs/promises";
import { join, dirname } from "path";
import { tmpdir } from "os";
import { writeArtifactPage } from "./artifact-page.js";
import { ensureLiveServer, addLiveDiagram, hasActiveConnections } from "./live-server.js";
import {
  getChildProcessCwd,
  getDiagramFilePath,
  getPreviewDir,
  saveDiagramSource,
  loadDiagramSource,
  loadDiagramOptions,
  resolveSize,
  validateSavePath,
  validateFormat,
  validateRenderOptions,
  getOpenCommand,
} from "./file-utils.js";
import { mcpLogger } from "./logger.js";
import { buildMermaidCliArgs, getMermaidCliPath } from "./mermaid-cli.js";
import { resolvePreviewMode } from "./preview-mode.js";
import type { RenderOptions } from "./types.js";
import {
  ALLOWED_FORMATS,
  DEFAULT_DIAGRAM_OPTIONS,
  DEFAULT_FORMAT,
  DEFAULT_PREVIEW_MODE,
  PREVIEW_MODE,
  RENDER_TEMP_DIR_PREFIX,
  type PreviewMode,
  type DiagramFormat,
} from "./constants.js";

const execFileAsync = promisify(execFile);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function createErrorResponse(text: string) {
  return { content: [{ type: "text", text }], isError: true };
}

/**
 * Runs a render in its own temp directory, readable by the current user only,
 * and removes it afterwards. A fixed directory under the system temp directory
 * is shared between users on some systems: another user could create it first
 * and place files or links at the paths a render is about to use.
 */
async function withRenderTempDir<T>(run: (tempDir: string) => Promise<T>): Promise<T> {
  const tempDir = await mkdtemp(join(tmpdir(), RENDER_TEMP_DIR_PREFIX));
  try {
    return await run(tempDir);
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch((error) => {
      mcpLogger.warn("Failed to remove render temp directory", {
        tempDir,
        error: errorMessage(error),
      });
    });
  }
}

export async function renderDiagram(options: RenderOptions, liveFilePath: string): Promise<void> {
  validateRenderOptions(options);
  const { diagram, previewId, format, theme, size } = options;

  mcpLogger.info(`Rendering diagram: ${previewId}`, { format, theme, size });

  await withRenderTempDir(async (tempDir) => {
    const inputFile = join(tempDir, `diagram-${previewId}.mmd`);
    const outputFile = join(tempDir, `diagram-${previewId}.${format}`);

    await writeFile(inputFile, diagram, "utf-8");

    const args = [getMermaidCliPath(), ...buildMermaidCliArgs(inputFile, outputFile, options)];
    const cwd = await getChildProcessCwd();

    mcpLogger.debug(`Executing mermaid-cli`, { args, cwd });

    try {
      const { stderr } = await execFileAsync(process.execPath, args, { cwd });
      if (stderr) {
        mcpLogger.debug(`mermaid-cli stderr`, { stderr });
      }
      await copyFile(outputFile, liveFilePath);
      mcpLogger.info(`Diagram rendered successfully: ${previewId}`);
    } catch (error) {
      const message = errorMessage(error);
      const stderrValue = error instanceof Error && "stderr" in error ? (error as any).stderr : "";
      const stderr = stderrValue ? `\n${stderrValue}` : "";
      mcpLogger.error(`Diagram rendering failed: ${previewId}`, { error: message });
      throw new Error(`${message}${stderr}`);
    }
  });
}

async function setupLivePreview(
  previewId: string,
  liveFilePath: string
): Promise<{ serverUrl: string; hasConnections: boolean }> {
  const port = await ensureLiveServer();
  const hasConnections = hasActiveConnections(previewId);

  await addLiveDiagram(previewId, liveFilePath);
  const serverUrl = `http://localhost:${port}/${previewId}`;

  if (!hasConnections) {
    mcpLogger.info(`Opening browser for new diagram: ${previewId}`, { serverUrl });
    const { command, args } = getOpenCommand(serverUrl);
    const cwd = await getChildProcessCwd();
    const child = spawn(command, args, { cwd, detached: true, stdio: "ignore" });
    child.on("error", (error) => {
      mcpLogger.warn("Failed to open browser", { error: error.message, serverUrl });
    });
    child.unref();
  } else {
    mcpLogger.info(`Reusing existing browser tab for diagram: ${previewId}`);
  }

  return { serverUrl, hasConnections };
}

function createLivePreviewResponse(
  liveFilePath: string,
  format: string,
  serverUrl: string,
  hasConnections: boolean
): any {
  const actionMessage = hasConnections
    ? `Mermaid diagram updated successfully.`
    : `Mermaid diagram rendered successfully and opened in browser.`;

  const liveMessage = hasConnections
    ? `\nDiagram updated. Browser will refresh automatically.`
    : `\nLive reload URL: ${serverUrl}\nThe diagram will auto-refresh when you update it.`;

  return {
    content: [
      {
        type: "text",
        text: `${actionMessage}\nWorking file: ${liveFilePath} (${format.toUpperCase()})${liveMessage}`,
      },
    ],
  };
}

function createArtifactResponse(liveFilePath: string, pagePath: string, previewId: string): any {
  return {
    content: [
      {
        type: "text",
        text:
          `Mermaid diagram rendered successfully.\nWorking file: ${liveFilePath} (SVG)\nArtifact page: ${pagePath}\n\n` +
          `Publish the artifact page with the Artifact tool to show it to the user. ` +
          `Republish this same path after every update of preview "${previewId}" so the artifact URL stays the same.`,
      },
    ],
  };
}

function createStaticRenderResponse(liveFilePath: string, format: string): any {
  return {
    content: [
      {
        type: "text",
        text: `Mermaid diagram rendered successfully.\nWorking file: ${liveFilePath} (${format.toUpperCase()})\n\nNote: A preview is only available for SVG format. Use mermaid_save to save this diagram to a permanent location.`,
      },
    ],
  };
}

export async function handleMermaidPreview(
  args: any,
  defaultMode: PreviewMode = DEFAULT_PREVIEW_MODE
) {
  const diagram = args.diagram as string;
  const previewId = args.preview_id as string;
  const format = (args.format as string) ?? DEFAULT_FORMAT;
  const theme = (args.theme as string) ?? DEFAULT_DIAGRAM_OPTIONS.theme;
  const background = (args.background as string) ?? DEFAULT_DIAGRAM_OPTIONS.background;
  const size = resolveSize(args) ?? DEFAULT_DIAGRAM_OPTIONS.size;
  const scale = (args.scale as number) ?? DEFAULT_DIAGRAM_OPTIONS.scale;

  if (!diagram) {
    throw new Error("diagram parameter is required");
  }
  if (!previewId) {
    throw new Error("preview_id parameter is required");
  }

  const renderOptions = { diagram, previewId, format, theme, background, size, scale };

  let mode: PreviewMode;
  try {
    validateRenderOptions(renderOptions);
    mode = resolvePreviewMode(args.mode as string | undefined, defaultMode);
  } catch (error) {
    return createErrorResponse(errorMessage(error));
  }

  const previewDir = getPreviewDir(previewId);
  await mkdir(previewDir, { recursive: true });
  const liveFilePath = getDiagramFilePath(previewId, format);

  try {
    await saveDiagramSource(previewId, diagram, { theme, background, size, scale });
    await renderDiagram(renderOptions, liveFilePath);

    if (format === "svg") {
      if (mode === PREVIEW_MODE.ARTIFACT) {
        const pagePath = await writeArtifactPage(previewId, liveFilePath, background);
        return createArtifactResponse(liveFilePath, pagePath, previewId);
      }
      const { serverUrl, hasConnections } = await setupLivePreview(previewId, liveFilePath);
      return createLivePreviewResponse(liveFilePath, format, serverUrl, hasConnections);
    } else {
      return createStaticRenderResponse(liveFilePath, format);
    }
  } catch (error) {
    return createErrorResponse(`Error rendering Mermaid diagram: ${errorMessage(error)}`);
  }
}

/**
 * A preview writes only its own format, so a rendered file is out of date once
 * another format of the same diagram is newer than it.
 */
async function isRenderCurrent(previewId: string, format: DiagramFormat): Promise<boolean> {
  const times = await Promise.all(
    ALLOWED_FORMATS.map((each) =>
      stat(getDiagramFilePath(previewId, each)).then(
        (stats) => stats.mtimeMs,
        () => 0
      )
    )
  );
  const own = times[ALLOWED_FORMATS.indexOf(format)];
  return own > 0 && own >= Math.max(...times);
}

export async function handleMermaidSave(args: any) {
  const savePath = args.save_path as string;
  const previewId = args.preview_id as string;
  const format = (args.format as string) ?? DEFAULT_FORMAT;

  if (!savePath) {
    throw new Error("save_path parameter is required");
  }
  if (!previewId) {
    throw new Error("preview_id parameter is required");
  }

  // Validate save path to prevent path traversal attacks
  try {
    validateSavePath(savePath);
  } catch (error) {
    mcpLogger.error("Save path validation failed", {
      savePath,
      error: errorMessage(error),
    });
    return createErrorResponse(`Invalid save path: ${errorMessage(error)}`);
  }

  try {
    validateFormat(format);
  } catch (error) {
    return createErrorResponse(errorMessage(error));
  }

  try {
    const liveFilePath = getDiagramFilePath(previewId, format);

    if (!(await isRenderCurrent(previewId, format as DiagramFormat))) {
      const diagram = await loadDiagramSource(previewId);
      const options = await loadDiagramOptions(previewId);
      await renderDiagram({ ...options, diagram, previewId, format }, liveFilePath);
    }

    const saveDir = dirname(savePath);
    await mkdir(saveDir, { recursive: true });
    await copyFile(liveFilePath, savePath);

    return {
      content: [
        {
          type: "text",
          text: `Diagram saved to: ${savePath} (${format.toUpperCase()})`,
        },
      ],
    };
  } catch (error) {
    return createErrorResponse(`Error saving diagram: ${errorMessage(error)}`);
  }
}
