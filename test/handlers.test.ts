import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleMermaidPreview, handleMermaidSave } from "../src/handlers.js";
import {
  getAppDir,
  getPreviewDir,
  getDiagramFilePath,
  getDiagramOptionsPath,
} from "../src/file-utils.js";
import { ensureLiveServer } from "../src/live-server.js";
import { readdir, unlink, access, writeFile, readFile, utimes } from "fs/promises";
import { existsSync, readFileSync, statSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { basename, dirname, join } from "path";
import { execFile, spawn } from "child_process";
import { getMermaidCliPath } from "../src/mermaid-cli.js";
import { RENDER_TEMP_DIR_PREFIX } from "../src/constants.js";
import { setupTestEnvWithPreview, restoreTestEnv } from "./helpers/env-helpers.js";

// Mock child_process to avoid actually running mmdc and opening browser
vi.mock("child_process", () => ({
  execFile: vi.fn((_file: string, args: string[], ...rest: unknown[]) => {
    const callback = rest[rest.length - 1] as Function;
    const outputIndex = args.indexOf("-o");
    if (outputIndex !== -1 && outputIndex + 1 < args.length) {
      const outputFile = args[outputIndex + 1];
      const fs = require("fs");
      const path = require("path");
      const dir = path.dirname(outputFile);

      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const ext = path.extname(outputFile);
      if (ext === ".svg") {
        fs.writeFileSync(outputFile, "<svg>test</svg>", "utf-8");
      } else if (ext === ".png") {
        fs.writeFileSync(outputFile, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      } else if (ext === ".pdf") {
        fs.writeFileSync(outputFile, "%PDF-1.4\n", "utf-8");
      } else {
        fs.writeFileSync(outputFile, "test", "utf-8");
      }

      callback(null, { stdout: "", stderr: "" });
    } else {
      callback(null, { stdout: "", stderr: "" });
    }
  }),
  spawn: vi.fn(() => ({
    unref: vi.fn(),
    on: vi.fn(),
  })),
}));

vi.mock("../src/live-server.js", () => ({
  ensureLiveServer: vi.fn(async () => 3737),
  addLiveDiagram: vi.fn(async () => {}),
  hasActiveConnections: vi.fn(() => false),
}));

describe("handleMermaidPreview", () => {
  const testPreviewId = "test-preview";
  let testDir: string;

  beforeEach(async () => {
    testDir = await setupTestEnvWithPreview(testPreviewId);
  });

  afterEach(async () => {
    await restoreTestEnv();
  });

  it("should throw error when diagram parameter is missing", async () => {
    await expect(
      handleMermaidPreview({ diagram: undefined, preview_id: testPreviewId })
    ).rejects.toThrow("diagram parameter is required");
  });

  it("should throw error when preview_id parameter is missing", async () => {
    await expect(
      handleMermaidPreview({ diagram: "graph TD; A-->B", preview_id: undefined })
    ).rejects.toThrow("preview_id parameter is required");
  });

  it("should use default values when optional parameters are not provided", async () => {
    const result = await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
    });

    expect(result.isError).toBeUndefined();
  });

  it("should accept all valid parameters", async () => {
    const result = await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      format: "svg",
      theme: "dark",
      background: "transparent",
      size: 1024,
      scale: 3,
    });

    expect(result.isError).toBeUndefined();
  });

  it("should save diagram source and options", async () => {
    await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      theme: "dark",
      background: "white",
      size: 800,
      scale: 2,
    });

    const files = await readdir(testDir);
    expect(files).toContain("diagram.mmd");
    expect(files).toContain("options.json");
  });

  it("should map deprecated width and height to the larger size", async () => {
    await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      width: 768,
      height: 1024,
    });

    const options = JSON.parse(await readFile(getDiagramOptionsPath(testPreviewId), "utf-8"));
    expect(options).toMatchObject({ size: 1024 });
    expect(options).not.toHaveProperty("width");
  });

  it("should indicate live preview for SVG format", async () => {
    const result = await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      format: "svg",
    });

    expect(result.content[0].text).toContain("Live reload");
  });

  it("should write a self-contained artifact page in artifact mode", async () => {
    vi.mocked(ensureLiveServer).mockClear();

    const result = await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      background: "#F0F0F0",
      mode: "artifact",
    });

    const pagePath = join(getPreviewDir(testPreviewId), "artifact.html");
    const page = await readFile(pagePath, "utf-8");

    expect(result.content[0].text).toContain(`Artifact page: ${pagePath}`);
    expect(page).toContain(`<title>${testPreviewId}</title>`);
    expect(page).toContain("<svg>test</svg>");
    expect(page).toContain("background: #F0F0F0");
    expect(page).toContain('id="copy-svg"');
    expect(page).not.toMatch(/\{\{\w+\}\}|<link|<script src|<!doctype/i);
    expect(page).not.toMatch(/WebSocket|download|fetch\(/);
    expect(ensureLiveServer).not.toHaveBeenCalled();
  });

  it("should render non-SVG formats as static files in artifact mode", async () => {
    const result = await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      format: "png",
      mode: "artifact",
    });

    expect(result.content[0].text).toContain("A preview is only available for SVG");
    expect(result.content[0].text).not.toContain("Artifact page:");
  });

  it("should use the default mode when the mode argument is omitted", async () => {
    const result = await handleMermaidPreview(
      { diagram: "graph TD; A-->B", preview_id: testPreviewId },
      "artifact"
    );

    expect(result.content[0].text).toContain("Artifact page:");
  });

  it("should let the mode argument override the default mode", async () => {
    const result = await handleMermaidPreview(
      { diagram: "graph TD; A-->B", preview_id: testPreviewId, mode: "live" },
      "artifact"
    );

    expect(result.content[0].text).not.toContain("Artifact page:");
  });

  it("should reject an unknown mode", async () => {
    const result = await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      mode: "popup",
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Invalid preview mode");
  });

  it("should indicate static render for PNG format", async () => {
    const result = await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      format: "png",
    });

    expect(result.content[0].text).toContain("A preview is only available for SVG");
  });

  it("should indicate static render for PDF format", async () => {
    const result = await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      format: "pdf",
    });

    expect(result.content[0].text).toContain("A preview is only available for SVG");
  });

  it("should include stderr details in error when rendering fails", async () => {
    const mockExecFile = vi.mocked(execFile);
    mockExecFile.mockImplementationOnce((_file: string, _args: any, ...rest: any[]) => {
      const callback = rest[rest.length - 1];
      const error: any = new Error("Command failed: npx mmdc");
      error.stderr = "Parse error on line 3: invalid syntax near 'graph'";
      callback(error, { stdout: "", stderr: error.stderr });
    });

    const result = await handleMermaidPreview({
      diagram: "invalid diagram syntax",
      preview_id: testPreviewId,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Parse error on line 3");
    expect(result.content[0].text).toContain("Command failed");
  });

  it("should show original error message when stderr is empty", async () => {
    const mockExecFile = vi.mocked(execFile);
    mockExecFile.mockImplementationOnce((_file: string, _args: any, ...rest: any[]) => {
      const callback = rest[rest.length - 1];
      const error = new Error("Command failed: npx mmdc");
      callback(error, { stdout: "", stderr: "" });
    });

    const result = await handleMermaidPreview({
      diagram: "invalid diagram syntax",
      preview_id: testPreviewId,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Command failed");
  });

  it("should run the bundled mermaid-cli with the current node binary", async () => {
    const mockExecFile = vi.mocked(execFile);
    mockExecFile.mockClear();

    await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
    });

    expect(mockExecFile).toHaveBeenCalled();
    const [file, args] = mockExecFile.mock.calls[0] as [string, string[], unknown];
    expect(file).toBe(process.execPath);
    expect(args[0]).toBe(getMermaidCliPath());
  });

  it("should run mermaid-cli from the app directory, not the server's working directory", async () => {
    const mockExecFile = vi.mocked(execFile);
    mockExecFile.mockClear();

    await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
    });

    const options = mockExecFile.mock.calls[0][2] as { cwd?: string };
    expect(options.cwd).toBe(getAppDir());
    expect(options.cwd).not.toBe(process.cwd());
    await expect(access(options.cwd!)).resolves.toBeUndefined();
  });

  describe("render temp directory", () => {
    const LEGACY_SHARED_TEMP_DIR = join(tmpdir(), "claude-mermaid");
    const OWNER_ONLY_MODE = 0o700;
    const PERMISSION_BITS = 0o777;

    const renderTempDir = (callIndex: number): string => {
      const args = vi.mocked(execFile).mock.calls[callIndex][1] as string[];
      return dirname(args[args.indexOf("-i") + 1]);
    };

    beforeEach(() => {
      vi.mocked(execFile).mockClear();
    });

    it("should render in a private directory and remove it afterwards", async () => {
      const diagram = "graph TD; A-->B";
      let seen: { mode: number; source: string } | undefined;
      vi.mocked(execFile).mockImplementationOnce((_file: string, args: any, ...rest: any[]) => {
        const inputFile = args[args.indexOf("-i") + 1];
        seen = {
          mode: statSync(dirname(inputFile)).mode & PERMISSION_BITS,
          source: readFileSync(inputFile, "utf-8"),
        };
        writeFileSync(args[args.indexOf("-o") + 1], "<svg>test</svg>", "utf-8");
        rest[rest.length - 1](null, { stdout: "", stderr: "" });
        return undefined as any;
      });

      const result = await handleMermaidPreview({ diagram, preview_id: testPreviewId });

      const tempDir = renderTempDir(0);
      expect(result.isError).toBeUndefined();
      expect(dirname(tempDir)).toBe(tmpdir());
      expect(basename(tempDir).startsWith(RENDER_TEMP_DIR_PREFIX)).toBe(true);
      expect(tempDir).not.toBe(LEGACY_SHARED_TEMP_DIR);
      expect(seen?.source).toBe(diagram);
      if (process.platform !== "win32") {
        expect(seen?.mode).toBe(OWNER_ONLY_MODE);
      }
      expect(existsSync(tempDir)).toBe(false);
    });

    it("should use a different directory for each render", async () => {
      await handleMermaidPreview({ diagram: "graph TD; A-->B", preview_id: testPreviewId });
      await handleMermaidPreview({ diagram: "graph TD; A-->C", preview_id: testPreviewId });

      expect(renderTempDir(0)).not.toBe(renderTempDir(1));
    });

    it("should remove the directory when rendering fails", async () => {
      vi.mocked(execFile).mockImplementationOnce((_file: string, _args: any, ...rest: any[]) => {
        rest[rest.length - 1](new Error("Command failed"), { stdout: "", stderr: "" });
        return undefined as any;
      });

      const result = await handleMermaidPreview({
        diagram: "invalid diagram syntax",
        preview_id: testPreviewId,
      });

      expect(result.isError).toBe(true);
      expect(existsSync(renderTempDir(0))).toBe(false);
    });
  });

  it("should open the browser from the app directory, not the server's working directory", async () => {
    const mockSpawn = vi.mocked(spawn);
    mockSpawn.mockClear();

    await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
    });

    expect(mockSpawn).toHaveBeenCalledTimes(1);
    const options = mockSpawn.mock.calls[0][2] as { cwd?: string };
    expect(options.cwd).toBe(getAppDir());
    expect(options.cwd).not.toBe(process.cwd());
  });

  it("should reject background with shell metacharacters without invoking mermaid-cli", async () => {
    const mockExecFile = vi.mocked(execFile);
    mockExecFile.mockClear();

    const result = await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      background: "red & calc.exe",
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Invalid background");
    expect(mockExecFile).not.toHaveBeenCalled();
  });

  it.each([
    ["preview_id", { preview_id: "../escape" }, "Invalid preview ID"],
    ["theme", { theme: "dark|whoami" }, "Invalid theme"],
    ["format", { format: "" }, "Invalid format"],
    ["size", { size: 0 }, "Invalid size"],
    ["format", { format: "svg&calc" }, "Invalid format"],
    ["size", { size: "800&calc" }, "Invalid size"],
    ["size", { size: -1 }, "Invalid size"],
    ["width", { width: "800&calc" }, "Invalid size"],
    ["height", { height: -1 }, "Invalid size"],
    ["scale", { scale: Infinity }, "Invalid scale"],
  ])(
    "should reject invalid %s without invoking mermaid-cli",
    async (_label, overrides, message) => {
      const mockExecFile = vi.mocked(execFile);
      mockExecFile.mockClear();

      const result = await handleMermaidPreview({
        diagram: "graph TD; A-->B",
        preview_id: testPreviewId,
        ...overrides,
      });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(message);
      expect(mockExecFile).not.toHaveBeenCalled();
    }
  );
});

describe("handleMermaidSave", () => {
  const testPreviewId = "test-save";

  beforeEach(async () => {
    await setupTestEnvWithPreview(testPreviewId);

    await handleMermaidPreview({
      diagram: "graph TD; A-->B",
      preview_id: testPreviewId,
      format: "svg",
    });
  });

  afterEach(async () => {
    await restoreTestEnv();
  });

  it("should throw error when save_path parameter is missing", async () => {
    await expect(
      handleMermaidSave({ save_path: undefined, preview_id: testPreviewId })
    ).rejects.toThrow("save_path parameter is required");
  });

  it("should throw error when preview_id parameter is missing", async () => {
    await expect(
      handleMermaidSave({ save_path: "./test.svg", preview_id: undefined })
    ).rejects.toThrow("preview_id parameter is required");
  });

  it("should use default format svg", async () => {
    const result = await handleMermaidSave({
      save_path: "/tmp/test-diagram.svg",
      preview_id: testPreviewId,
    });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toContain("SVG");
  });

  it("should support saving to different formats", async () => {
    const formats = ["svg", "png", "pdf"];

    for (const format of formats) {
      const result = await handleMermaidSave({
        save_path: `/tmp/test-diagram.${format}`,
        preview_id: testPreviewId,
        format,
      });

      expect(result.isError).toBeUndefined();
    }
  });

  it("should re-render if target format does not exist", async () => {
    const result = await handleMermaidSave({
      save_path: "/tmp/test-diagram.png",
      preview_id: testPreviewId,
      format: "png",
    });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toContain("PNG");

    const pngPath = getDiagramFilePath(testPreviewId, "png");
    await access(pngPath);
    await unlink(pngPath);
  });

  it.each([
    ["svg", "png"],
    ["png", "svg"],
    ["pdf", "svg"],
  ])("should re-render a %s that is older than a later %s preview", async (saved, previewed) => {
    const stalePath = getDiagramFilePath(testPreviewId, saved);
    await writeFile(stalePath, "stale");
    await utimes(stalePath, new Date(0), new Date(1000));
    await handleMermaidPreview({
      diagram: "graph LR; New-->Diagram",
      preview_id: testPreviewId,
      format: previewed,
    });
    vi.mocked(execFile).mockClear();

    const args = {
      save_path: `/tmp/test-stale.${saved}`,
      preview_id: testPreviewId,
      format: saved,
    };
    await handleMermaidSave(args);
    await handleMermaidSave(args);

    expect(await readFile(args.save_path, "utf-8")).not.toBe("stale");
    // The second save reuses the file the first one rendered
    expect(execFile).toHaveBeenCalledTimes(1);
  });

  it("should copy the previewed file without rendering it again", async () => {
    vi.mocked(execFile).mockClear();

    const result = await handleMermaidSave({
      save_path: "/tmp/test-diagram.svg",
      preview_id: testPreviewId,
    });

    expect(result.isError).toBeUndefined();
    expect(execFile).not.toHaveBeenCalled();
  });

  it("should reject invalid format without invoking mermaid-cli", async () => {
    const mockExecFile = vi.mocked(execFile);
    mockExecFile.mockClear();

    const result = await handleMermaidSave({
      save_path: "/tmp/test-diagram.svg",
      preview_id: testPreviewId,
      format: "svg&calc",
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Invalid format");
    expect(mockExecFile).not.toHaveBeenCalled();
  });

  it("should not re-render with tampered stored options", async () => {
    const mockExecFile = vi.mocked(execFile);
    mockExecFile.mockClear();
    await writeFile(
      getDiagramOptionsPath(testPreviewId),
      JSON.stringify({
        theme: "dark & calc.exe",
        background: "white",
        size: 800,
        scale: 2,
      })
    );

    const result = await handleMermaidSave({
      save_path: "/tmp/test-diagram.pdf",
      preview_id: testPreviewId,
      format: "pdf",
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Invalid theme");
    expect(mockExecFile).not.toHaveBeenCalled();
  });

  it("should handle missing diagram source when saving", async () => {
    const result = await handleMermaidSave({
      save_path: "/tmp/test-diagram.svg",
      preview_id: "non-existent-preview",
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error saving diagram");
  });
});
