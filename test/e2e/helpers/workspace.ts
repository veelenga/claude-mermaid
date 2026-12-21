import { mkdir, mkdtemp, realpath, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

const APP_NAME = "claude-mermaid";
const WORKSPACE_PREFIX = "claude-mermaid-e2e-";
// Best effort, with few retries: on Windows a browser that a test opened can
// keep the app directory in use, and retries multiply at each directory level
const CLEANUP_OPTIONS = { recursive: true, force: true, maxRetries: 2, retryDelay: 100 };

export interface Workspace {
  /** Root of the workspace; everything below is removed by cleanup(). */
  root: string;
  /** Stands in for the project the host opened; the server starts here. */
  projectDir: string;
  /** Used as XDG_CONFIG_HOME, so the real config directory is never touched. */
  configDir: string;
  /** The server's app directory inside configDir. */
  appDir: string;
  /** Used as the system temp directory for the server. */
  tempDir: string;
  /** Environment that points the server at this workspace. */
  env: Record<string, string>;
  /** Path of a preview's rendered file. */
  previewFile(previewId: string, fileName: string): string;
  cleanup(): Promise<void>;
}

export async function createWorkspace(): Promise<Workspace> {
  // realpath: on macOS the temp directory is reached through a symlink, and
  // child processes report the resolved path.
  const root = await realpath(await mkdtemp(join(tmpdir(), WORKSPACE_PREFIX)));
  const projectDir = join(root, "project");
  const configDir = join(root, "config");
  const tempDir = join(root, "tmp");
  const appDir = join(configDir, APP_NAME);
  await Promise.all([projectDir, configDir, tempDir].map((dir) => mkdir(dir)));

  return {
    root,
    projectDir,
    configDir,
    appDir,
    tempDir,
    env: {
      XDG_CONFIG_HOME: configDir,
      // os.tmpdir() reads TMPDIR on POSIX and TEMP/TMP on Windows
      TMPDIR: tempDir,
      TEMP: tempDir,
      TMP: tempDir,
      CLAUDE_MERMAID_PREVIEW: "artifact",
    },
    previewFile: (previewId, fileName) => join(appDir, "live", previewId, fileName),
    cleanup: () => rm(root, CLEANUP_OPTIONS).catch(() => {}),
  };
}
