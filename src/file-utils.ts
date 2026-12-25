import { mkdir, readdir, unlink, readFile, writeFile, rmdir } from "fs/promises";
import { join, posix, win32 } from "path";
import { tmpdir } from "os";
import {
  APP_NAME,
  BACKGROUND_REGEX,
  PREVIEW_ID_REGEX,
  UNIX_SYSTEM_PATHS,
  WINDOWS_SYSTEM_PATHS,
  FILE_NAMES,
  DIR_NAMES,
  ALLOWED_THEMES,
  ALLOWED_FORMATS,
  DEFAULT_DIAGRAM_OPTIONS,
  PREVIEW_MODES,
  type PreviewMode,
} from "./constants.js";
import type { DiagramOptions, RenderOptions } from "./types.js";

export function getConfigDir(): string {
  const xdg = process.env.XDG_CONFIG_HOME;
  if (xdg && xdg.trim()) return xdg;
  const homeDir = process.env.HOME || process.env.USERPROFILE || tmpdir();
  return join(homeDir, ".config");
}

export function getAppDir(): string {
  return join(getConfigDir(), APP_NAME);
}

/**
 * Working directory for child processes. The server inherits the directory the
 * host opened, and a program started there can pick up configuration or
 * executables from it: Puppeteer loads its configuration from the working
 * directory upward, and Windows looks for a bare program name there before
 * PATH. Child processes run from the app directory instead.
 */
export async function getChildProcessCwd(): Promise<string> {
  const appDir = getAppDir();
  await mkdir(appDir, { recursive: true });
  return appDir;
}

export function getLiveDir(): string {
  return join(getAppDir(), DIR_NAMES.LIVE);
}

export function getLogsDir(): string {
  return join(getAppDir(), DIR_NAMES.LOGS);
}

/**
 * Validates that previewId is safe to use in file paths
 * Only allows alphanumeric characters, hyphens, and underscores
 */
export function validatePreviewId(previewId: string): void {
  if (!previewId || !PREVIEW_ID_REGEX.test(previewId)) {
    throw new Error(
      "Invalid preview ID format. Only alphanumeric characters, hyphens, and underscores are allowed."
    );
  }
}

/**
 * Validates that a background color string is safe to pass as a CLI argument.
 * Accepts CSS named colors, hex, and rgb/rgba/hsl/hsla functions — rejects
 * anything that could be interpreted as a shell metacharacter on Windows,
 * where the child process is launched via `cmd.exe /c`.
 */
export function validateBackground(background: string): void {
  if (!background || !BACKGROUND_REGEX.test(background)) {
    throw new Error(
      "Invalid background color. Use a CSS named color (e.g. 'transparent'), hex (e.g. '#F0F0F0'), or rgb/rgba/hsl/hsla(...)."
    );
  }
}

function validateAllowed(label: string, value: string, allowed: readonly string[]): void {
  if (!allowed.includes(value)) {
    throw new Error(`Invalid ${label}: "${value}". Allowed values: ${allowed.join(", ")}.`);
  }
}

export function validateTheme(theme: string): void {
  validateAllowed("theme", theme, ALLOWED_THEMES);
}

export function validateFormat(format: string): void {
  validateAllowed("format", format, ALLOWED_FORMATS);
}

export function validatePreviewMode(mode: string): asserts mode is PreviewMode {
  validateAllowed("preview mode", mode, PREVIEW_MODES);
}

export function validateDimension(label: string, value: number): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${label}: "${value}". Must be a positive number.`);
  }
}

export function validateRenderOptions(options: RenderOptions): void {
  validatePreviewId(options.previewId);
  validateFormat(options.format);
  validateTheme(options.theme);
  validateBackground(options.background);
  validateDimension("size", options.size);
  validateDimension("scale", options.scale);
}

export function getPreviewDir(previewId: string): string {
  validatePreviewId(previewId);
  return join(getLiveDir(), previewId);
}

export function getDiagramFilePath(previewId: string, format: string): string {
  return join(getPreviewDir(previewId), `diagram.${format}`);
}

export function getDiagramSourcePath(previewId: string): string {
  return join(getPreviewDir(previewId), FILE_NAMES.DIAGRAM_SOURCE);
}

export function getDiagramOptionsPath(previewId: string): string {
  return join(getPreviewDir(previewId), FILE_NAMES.DIAGRAM_OPTIONS);
}

// Re-export DiagramOptions type from types.ts for backward compatibility
export type { DiagramOptions } from "./types.js";

// Re-export DEFAULT_DIAGRAM_OPTIONS from constants.ts for backward compatibility
export { DEFAULT_DIAGRAM_OPTIONS };

export async function saveDiagramSource(
  previewId: string,
  diagram: string,
  options: DiagramOptions
): Promise<void> {
  const sourcePath = getDiagramSourcePath(previewId);
  const optionsPath = getDiagramOptionsPath(previewId);
  await writeFile(sourcePath, diagram, "utf-8");
  await writeFile(optionsPath, JSON.stringify(options, null, 2), "utf-8");
}

export async function loadDiagramSource(previewId: string): Promise<string> {
  const sourcePath = getDiagramSourcePath(previewId);
  return await readFile(sourcePath, "utf-8");
}

export async function loadDiagramOptions(previewId: string): Promise<DiagramOptions> {
  const optionsPath = getDiagramOptionsPath(previewId);
  const content = await readFile(optionsPath, "utf-8");
  return withDefaultOptions(JSON.parse(content));
}

interface SizeSource {
  size?: number;
  width?: number;
  height?: number;
}

export function resolveSize(source: SizeSource): number | undefined {
  if (source.size !== undefined) {
    return source.size;
  }
  const legacy = [source.width, source.height].filter((value) => value !== undefined);
  return legacy.length > 0 ? Math.max(...legacy) : undefined;
}

function withDefaultOptions(stored: Partial<DiagramOptions> & SizeSource): DiagramOptions {
  return {
    theme: stored.theme ?? DEFAULT_DIAGRAM_OPTIONS.theme,
    background: stored.background ?? DEFAULT_DIAGRAM_OPTIONS.background,
    size: resolveSize(stored) ?? DEFAULT_DIAGRAM_OPTIONS.size,
    scale: stored.scale ?? DEFAULT_DIAGRAM_OPTIONS.scale,
  };
}

/**
 * Helper function to delete a directory and all its contents
 * @param dirPath - The absolute path to the directory to delete
 */
async function deleteDiagramDirectory(dirPath: string): Promise<void> {
  const files = await readdir(dirPath);
  for (const file of files) {
    await unlink(join(dirPath, file));
  }
  await rmdir(dirPath);
}

export async function deleteDiagram(previewId: string): Promise<void> {
  validatePreviewId(previewId);
  const dirPath = getPreviewDir(previewId);

  try {
    await deleteDiagramDirectory(dirPath);
  } catch (error) {
    throw new Error(
      `Failed to delete diagram: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

const PARENT_DIRECTORY = "..";

type PlatformPath = typeof posix;

/**
 * Path rules of the platform the server runs on. Chosen from process.platform
 * so both sets of rules stay testable on any machine.
 */
function getPlatformPath(): PlatformPath {
  return process.platform === "win32" ? win32 : posix;
}

function getSystemPaths(): readonly string[] {
  return process.platform === "win32" ? WINDOWS_SYSTEM_PATHS : UNIX_SYSTEM_PATHS;
}

/**
 * Whether target is the directory itself or lies inside it. Comparing whole
 * path segments keeps a sibling that shares a prefix (/etcetera next to /etc)
 * out, and the Windows rules ignore letter case.
 */
function isInsideDirectory(directory: string, target: string, pathApi: PlatformPath): boolean {
  const relativePath = pathApi.relative(directory, target);
  const leavesDirectory =
    relativePath === PARENT_DIRECTORY || relativePath.startsWith(PARENT_DIRECTORY + pathApi.sep);
  return !leavesDirectory && !pathApi.isAbsolute(relativePath);
}

/**
 * Refuses a save into a well-known system directory, which is almost always a
 * mistake. This is not a security boundary: the server writes with the current
 * user's permissions, links are not resolved, and the list is not exhaustive.
 * @throws Error if the path contains a null byte or points into a system directory
 */
export function validateSavePath(savePath: string): void {
  if (savePath.includes("\0")) {
    throw new Error("Path contains null bytes");
  }

  const pathApi = getPlatformPath();
  const absolutePath = pathApi.resolve(savePath);
  const isSystemPath = getSystemPaths().some((systemPath) =>
    isInsideDirectory(systemPath, absolutePath, pathApi)
  );

  if (isSystemPath) {
    throw new Error("Cannot write to system directories");
  }
}

/**
 * Requires the destination to carry the extension of the saved format, so a
 * save cannot replace a file of another kind, such as a shell profile or a
 * git hook.
 * @throws Error if the extension does not match the format
 */
export function validateSaveExtension(savePath: string, format: string): void {
  const expectedExtension = `.${format}`;
  const extension = getPlatformPath().extname(savePath).toLowerCase();

  if (extension !== expectedExtension) {
    throw new Error(
      `Path must end with "${expectedExtension}" to save as ${format}. ` +
        "Change the file extension or pass the matching format."
    );
  }
}

export interface OpenCommand {
  command: string;
  args: string[];
}

const WINDOWS_DEFAULT_SYSTEM_ROOT = "C:\\Windows";

/**
 * Absolute path to cmd.exe. Windows searches the working directory for a bare
 * program name before PATH, so the name alone could resolve to a file there.
 */
function getWindowsCommandInterpreter(): string {
  const systemRoot = process.env.SystemRoot || process.env.windir || WINDOWS_DEFAULT_SYSTEM_ROOT;
  return win32.join(systemRoot, "System32", "cmd.exe");
}

export function getOpenCommand(url: string): OpenCommand {
  switch (process.platform) {
    case "darwin":
      return { command: "open", args: [url] };
    case "win32":
      return { command: getWindowsCommandInterpreter(), args: ["/c", "start", "", url] };
    default:
      return { command: "xdg-open", args: [url] };
  }
}
