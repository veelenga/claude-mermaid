import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { execFile } from "child_process";
import { existsSync } from "fs";
import { copyFile, mkdir, readdir, readFile, rm, symlink, writeFile } from "fs/promises";
import { delimiter, join } from "path";
import { promisify } from "util";
import { RENDER_TEMP_DIR_PREFIX } from "../../src/constants.js";
import {
  plantBrowserOpeners,
  plantBrowserPathInPackageJson,
  plantPuppeteerConfig,
  waitForFile,
} from "./helpers/markers.js";
import { startServer, type ServerOptions, type ServerSession } from "./helpers/server-session.js";
import { createWorkspace, type Workspace } from "./helpers/workspace.js";

const execFileAsync = promisify(execFile);

const IS_WINDOWS = process.platform === "win32";
const IS_CI = Boolean(process.env.CI);
const PREVIEW_ID = "e2e";
const DIAGRAM = "graph TD; Start-->Finish";
const INVALID_DIAGRAM = "graph TD; Start--";
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const BROWSER_OPEN_TIMEOUT_MS = 5000;
// How long to give a planted program to run before concluding that it did not
const PLANTED_PROGRAM_GRACE_MS = 3000;

describe("claude-mermaid server (end to end)", () => {
  let workspace: Workspace;
  let session: ServerSession | undefined;

  const start = async (options: Partial<ServerOptions> = {}): Promise<ServerSession> => {
    session = await startServer({
      cwd: options.cwd ?? workspace.projectDir,
      env: { ...workspace.env, ...options.env },
    });
    return session;
  };

  const preview = (server: ServerSession, args: Record<string, unknown> = {}) =>
    server.callTool("mermaid_preview", { diagram: DIAGRAM, preview_id: PREVIEW_ID, ...args });

  beforeEach(async () => {
    workspace = await createWorkspace();
  });

  afterEach(async () => {
    await session?.close();
    session = undefined;
    await workspace.cleanup();
  });

  describe("rendering", () => {
    it("renders an SVG diagram and its artifact page", async () => {
      const result = await preview(await start());

      expect(result.isError).toBe(false);
      const svg = await readFile(workspace.previewFile(PREVIEW_ID, "diagram.svg"), "utf-8");
      expect(svg).toContain("<svg");
      expect(svg).toContain("Finish");
      const page = await readFile(workspace.previewFile(PREVIEW_ID, "artifact.html"), "utf-8");
      expect(page).toContain("<svg");
    });

    it("renders a PNG diagram", async () => {
      const result = await preview(await start(), { format: "png" });

      expect(result.isError).toBe(false);
      const png = await readFile(workspace.previewFile(PREVIEW_ID, "diagram.png"));
      expect(png.subarray(0, PNG_SIGNATURE.length)).toEqual(PNG_SIGNATURE);
    });

    it("reports the parser error for an invalid diagram", async () => {
      const result = await preview(await start(), { diagram: INVALID_DIAGRAM });

      expect(result.isError).toBe(true);
      expect(result.text).toMatch(/Parse error|Expecting/);
    });

    it("saves to a path relative to the directory the server was started in", async () => {
      const server = await start();
      await preview(server);

      const result = await server.callTool("mermaid_save", {
        save_path: "./docs/diagram.svg",
        preview_id: PREVIEW_ID,
      });

      expect(result.isError).toBe(false);
      const saved = await readFile(join(workspace.projectDir, "docs", "diagram.svg"), "utf-8");
      expect(saved).toContain("<svg");
    });

    it("saves the latest diagram after a preview in another format", async () => {
      const server = await start();
      const save = (name: string) =>
        server.callTool("mermaid_save", {
          save_path: name,
          preview_id: PREVIEW_ID,
          format: "png",
        });
      const saved = (name: string) => readFile(join(workspace.projectDir, name));

      await preview(server, { format: "png" });
      await save("first.png");
      await preview(server, { diagram: "graph LR; Changed-->Again-->More" });
      await save("second.png");

      expect((await saved("second.png")).equals(await saved("first.png"))).toBe(false);
    });
  });

  describe("files in the working directory", () => {
    let marker: string;

    beforeEach(() => {
      marker = join(workspace.root, "marker");
    });

    it("does not load a Puppeteer config from the working directory", async () => {
      await plantPuppeteerConfig(workspace.projectDir, marker);

      const result = await preview(await start());

      expect(result.isError).toBe(false);
      expect(existsSync(marker)).toBe(false);
    });

    it("does not load a Puppeteer config from a parent of the working directory", async () => {
      await plantPuppeteerConfig(workspace.projectDir, marker);
      const nestedDir = join(workspace.projectDir, "packages", "app");
      await mkdir(nestedDir, { recursive: true });

      const result = await preview(await start({ cwd: nestedDir }));

      expect(result.isError).toBe(false);
      expect(existsSync(marker)).toBe(false);
    });

    it.skipIf(IS_WINDOWS)(
      "does not start a browser named by a package.json in the working directory",
      async () => {
        await plantBrowserPathInPackageJson(workspace.projectDir, marker);

        const result = await preview(await start());

        expect(result.isError).toBe(false);
        expect(existsSync(marker)).toBe(false);
      }
    );

    // Shows that the marker would be left behind if the config were loaded, and
    // that a config kept with the user's own settings still works.
    it("loads a Puppeteer config from the user's config directory", async () => {
      await plantPuppeteerConfig(workspace.configDir, marker);

      const result = await preview(await start());

      expect(result.isError).toBe(false);
      expect(existsSync(marker)).toBe(true);
    });
  });

  describe("temp files", () => {
    const renderTempDirs = async (): Promise<string[]> =>
      (await readdir(workspace.tempDir)).filter((name) => name.startsWith(RENDER_TEMP_DIR_PREFIX));

    it("leaves no render directory behind after a render", async () => {
      await preview(await start());

      expect(await renderTempDirs()).toEqual([]);
    });

    it("leaves no render directory behind after a failed render", async () => {
      await preview(await start(), { diagram: INVALID_DIAGRAM });

      expect(await renderTempDirs()).toEqual([]);
    });

    // Creating a symlink on Windows needs a privilege that test runs lack
    it.skipIf(IS_WINDOWS)(
      "does not write through links placed in the shared temp directory",
      async () => {
        const original = "original content";
        const sharedDir = join(workspace.tempDir, "claude-mermaid");
        const linkedFiles = ["mmd", "svg"].map((extension) => ({
          target: join(workspace.root, `target.${extension}`),
          link: join(sharedDir, `diagram-${PREVIEW_ID}.${extension}`),
        }));
        await mkdir(sharedDir);
        for (const { target, link } of linkedFiles) {
          await writeFile(target, original, "utf-8");
          await symlink(target, link);
        }

        const result = await preview(await start());

        expect(result.isError).toBe(false);
        for (const { target } of linkedFiles) {
          expect(await readFile(target, "utf-8")).toBe(original);
        }
      }
    );
  });

  describe("opening the browser", () => {
    it.skipIf(IS_WINDOWS)("opens the live preview from the app directory", async () => {
      const openLog = join(workspace.root, "open.log");
      const binDir = join(workspace.root, "bin");
      await mkdir(binDir);
      await plantBrowserOpeners(binDir, openLog);
      const path = [binDir, process.env.PATH].join(delimiter);

      const result = await preview(
        await start({ env: { PATH: path, CLAUDE_MERMAID_PREVIEW: "live" } })
      );

      expect(result.isError).toBe(false);
      expect(await waitForFile(openLog, BROWSER_OPEN_TIMEOUT_MS)).toBe(true);
      const [startedIn, url] = (await readFile(openLog, "utf-8")).trim().split("\n");
      expect(startedIn).toBe(workspace.appDir);
      expect(url).toMatch(new RegExp(`^http://localhost:\\d+/${PREVIEW_ID}$`));
    });

    // A copy of node named cmd.exe stands in for a program planted in the
    // project. A preload script leaves a marker when a process with that name
    // starts. CI only: the real cmd.exe goes on to open a browser window.
    it.runIf(IS_WINDOWS && IS_CI)(
      "does not run a cmd.exe found in the working directory",
      async () => {
        const marker = join(workspace.root, "marker");
        const preload = join(workspace.root, "preload.cjs");
        const plantedProgram = join(workspace.projectDir, "cmd.exe");
        await writeFile(
          preload,
          [
            `if (require("path").basename(process.execPath).toLowerCase() === "cmd.exe") {`,
            `  require("fs").writeFileSync(${JSON.stringify(marker)}, "ran");`,
            "}",
            "",
          ].join("\n"),
          "utf-8"
        );
        await copyFile(process.execPath, plantedProgram);
        const env = { NODE_OPTIONS: `--require "${preload.replaceAll("\\", "/")}"` };

        // The planted program does leave the marker when it runs
        await execFileAsync(plantedProgram, ["-e", "0"], { env: { ...process.env, ...env } });
        expect(existsSync(marker)).toBe(true);
        await rm(marker);

        const result = await preview(
          await start({ env: { ...env, CLAUDE_MERMAID_PREVIEW: "live" } })
        );

        expect(result.isError).toBe(false);
        expect(await waitForFile(marker, PLANTED_PROGRAM_GRACE_MS)).toBe(false);
      }
    );
  });
});
