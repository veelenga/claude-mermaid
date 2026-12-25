import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi } from "vitest";
import {
  getLiveDir,
  getPreviewDir,
  getDiagramFilePath,
  getDiagramSourcePath,
  getDiagramOptionsPath,
  saveDiagramSource,
  loadDiagramSource,
  loadDiagramOptions,
  getConfigDir,
  validateBackground,
  validateSavePath,
  validateSaveExtension,
  validateTheme,
  validateFormat,
  getAppDir,
  getChildProcessCwd,
  getOpenCommand,
} from "../src/file-utils.js";
import { unlink, mkdir, rmdir, readdir, mkdtemp, rm, writeFile, stat } from "fs/promises";
import { tmpdir } from "os";
import { join, win32 } from "path";
import { setupTestEnv, restoreTestEnv } from "./helpers/env-helpers.js";

describe("File Utilities", () => {
  beforeAll(async () => {
    await setupTestEnv();
  });

  afterAll(async () => {
    await restoreTestEnv();
  });
  describe("getLiveDir", () => {
    it("should return path containing .config/claude-mermaid/live", () => {
      const liveDir = getLiveDir();
      expect(liveDir).toContain(".config");
      expect(liveDir).toContain("claude-mermaid");
      expect(liveDir).toContain("live");
    });

    it("should return consistent path on multiple calls", () => {
      const path1 = getLiveDir();
      const path2 = getLiveDir();
      expect(path1).toBe(path2);
    });

    it("should derive from config dir based on env", () => {
      const liveDir = getLiveDir();
      const homeDir = process.env.HOME || process.env.USERPROFILE || tmpdir();
      const expectedRoot = process.env.XDG_CONFIG_HOME || join(homeDir, ".config");
      expect(liveDir).toContain(expectedRoot);
    });
  });

  describe("getPreviewDir", () => {
    it("should return path with preview_id subdirectory", () => {
      const previewDir = getPreviewDir("architecture");
      expect(previewDir).toContain(join(".config", "claude-mermaid", "live"));
      expect(previewDir).toContain("architecture");
    });

    it("should support different preview_ids", () => {
      const archDir = getPreviewDir("architecture");
      const flowDir = getPreviewDir("flow");

      expect(archDir).toContain("architecture");
      expect(flowDir).toContain("flow");
      expect(archDir).not.toBe(flowDir);
    });

    describe("previewId validation", () => {
      it("should accept valid alphanumeric IDs", () => {
        expect(() => getPreviewDir("diagram123")).not.toThrow();
        expect(() => getPreviewDir("flow-chart")).not.toThrow();
        expect(() => getPreviewDir("my_diagram")).not.toThrow();
        expect(() => getPreviewDir("Diagram-123_test")).not.toThrow();
      });

      it("should reject empty or whitespace-only IDs", () => {
        expect(() => getPreviewDir("")).toThrow("Invalid preview ID format");
        expect(() => getPreviewDir("   ")).toThrow("Invalid preview ID format");
      });

      it("should reject path traversal attempts", () => {
        expect(() => getPreviewDir("../etc/passwd")).toThrow("Invalid preview ID format");
        expect(() => getPreviewDir("..")).toThrow("Invalid preview ID format");
        expect(() => getPreviewDir("foo/../bar")).toThrow("Invalid preview ID format");
      });

      it("should reject absolute paths", () => {
        expect(() => getPreviewDir("/etc/passwd")).toThrow("Invalid preview ID format");
        expect(() => getPreviewDir("/tmp/diagram")).toThrow("Invalid preview ID format");
      });

      it("should reject IDs with path separators", () => {
        expect(() => getPreviewDir("foo/bar")).toThrow("Invalid preview ID format");
        expect(() => getPreviewDir("foo\\bar")).toThrow("Invalid preview ID format");
      });

      it("should reject IDs with special characters", () => {
        expect(() => getPreviewDir("diagram@123")).toThrow("Invalid preview ID format");
        expect(() => getPreviewDir("test$diagram")).toThrow("Invalid preview ID format");
        expect(() => getPreviewDir("my diagram")).toThrow("Invalid preview ID format");
        expect(() => getPreviewDir("test;ls")).toThrow("Invalid preview ID format");
      });

      it("should reject IDs with null bytes", () => {
        expect(() => getPreviewDir("test\0diagram")).toThrow("Invalid preview ID format");
      });

      it("should reject IDs starting with dot", () => {
        expect(() => getPreviewDir(".hidden")).toThrow("Invalid preview ID format");
        expect(() => getPreviewDir("..secret")).toThrow("Invalid preview ID format");
      });
    });
  });

  describe("getConfigDir precedence", () => {
    let originalXdg: string | undefined;
    let originalHomeLocal: string | undefined;
    let createdDirs: string[];

    const makeTempDir = async (prefix: string): Promise<string> => {
      const dir = await mkdtemp(join(tmpdir(), prefix));
      createdDirs.push(dir);
      return dir;
    };

    beforeEach(() => {
      originalXdg = process.env.XDG_CONFIG_HOME;
      originalHomeLocal = process.env.HOME;
      createdDirs = [];
    });

    afterEach(async () => {
      if (originalXdg === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = originalXdg;

      if (originalHomeLocal === undefined) delete process.env.HOME;
      else process.env.HOME = originalHomeLocal;

      await Promise.all(createdDirs.map((dir) => rm(dir, { recursive: true, force: true })));
    });

    it("should prefer XDG_CONFIG_HOME when set", async () => {
      const xdgDir = await makeTempDir("claude-mermaid-xdg-");
      process.env.XDG_CONFIG_HOME = xdgDir;

      const cfg = getConfigDir();
      expect(cfg).toBe(xdgDir);

      const live = getLiveDir();
      expect(live).toBe(join(xdgDir, "claude-mermaid", "live"));
    });

    it("should fallback to HOME/.config when XDG unset", async () => {
      delete process.env.XDG_CONFIG_HOME;
      const tempHome = await makeTempDir("claude-mermaid-home-");
      process.env.HOME = tempHome;

      const cfg = getConfigDir();
      expect(cfg).toBe(join(tempHome, ".config"));

      const live = getLiveDir();
      expect(live).toBe(join(cfg, "claude-mermaid", "live"));
    });
  });

  describe("getDiagramFilePath", () => {
    it("should generate correct file path with preview_id and format", () => {
      const filePath = getDiagramFilePath("architecture", "svg");
      expect(filePath).toContain("architecture");
      expect(filePath).toContain("diagram.svg");
      expect(filePath).toContain(join(".config", "claude-mermaid", "live"));
    });

    it("should support different formats", () => {
      const svgPath = getDiagramFilePath("test", "svg");
      const pngPath = getDiagramFilePath("test", "png");
      const pdfPath = getDiagramFilePath("test", "pdf");

      expect(svgPath).toContain("test");
      expect(svgPath).toContain("diagram.svg");
      expect(pngPath).toContain("diagram.png");
      expect(pdfPath).toContain("diagram.pdf");
    });

    it("should place files in preview_id subdirectory", () => {
      const filePath = getDiagramFilePath("architecture", "svg");
      expect(filePath).toContain(join("live", "architecture", "diagram.svg"));
    });
  });

  describe("getDiagramSourcePath", () => {
    it("should return .mmd file in preview directory", () => {
      const sourcePath = getDiagramSourcePath("architecture");
      expect(sourcePath).toContain("architecture");
      expect(sourcePath).toContain("diagram.mmd");
    });
  });

  describe("getDiagramOptionsPath", () => {
    it("should return options.json file in preview directory", () => {
      const optionsPath = getDiagramOptionsPath("architecture");
      expect(optionsPath).toContain("architecture");
      expect(optionsPath).toContain("options.json");
    });
  });

  describe("saveDiagramSource and loadDiagramSource", () => {
    let testDir: string;
    const testPreviewId = "test-save-load";
    const testDiagram = "graph TD; A-->B";
    const testOptions = {
      theme: "dark",
      background: "transparent",
      size: 1024,
      scale: 3,
    };

    beforeEach(async () => {
      testDir = getPreviewDir(testPreviewId);
      await mkdir(testDir, { recursive: true });
    });

    afterEach(async () => {
      await rm(testDir, { recursive: true, force: true }).catch(() => {});
    });

    it("should save and load diagram source", async () => {
      await saveDiagramSource(testPreviewId, testDiagram, testOptions);
      const loadedDiagram = await loadDiagramSource(testPreviewId);
      expect(loadedDiagram).toBe(testDiagram);
    });

    it("should save and load diagram options", async () => {
      await saveDiagramSource(testPreviewId, testDiagram, testOptions);
      const loadedOptions = await loadDiagramOptions(testPreviewId);
      expect(loadedOptions).toEqual(testOptions);
    });

    it("should create both .mmd and options.json files", async () => {
      await saveDiagramSource(testPreviewId, testDiagram, testOptions);
      const files = await readdir(testDir);
      expect(files).toContain("diagram.mmd");
      expect(files).toContain("options.json");
    });

    it("should preserve all option properties", async () => {
      await saveDiagramSource(testPreviewId, testDiagram, testOptions);
      const loadedOptions = await loadDiagramOptions(testPreviewId);
      expect(loadedOptions.theme).toBe("dark");
      expect(loadedOptions.background).toBe("transparent");
      expect(loadedOptions.size).toBe(1024);
      expect(loadedOptions.scale).toBe(3);
    });

    it("should migrate width and height from older saved files to size", async () => {
      await writeFile(
        getDiagramOptionsPath(testPreviewId),
        JSON.stringify({ theme: "dark", background: "white", width: 1024, height: 768, scale: 3 })
      );
      const loadedOptions = await loadDiagramOptions(testPreviewId);
      expect(loadedOptions).toEqual({ theme: "dark", background: "white", size: 1024, scale: 3 });
    });
  });

  describe("validateSavePath", () => {
    const SYSTEM_DIRECTORY_ERROR = "Cannot write to system directories";
    const originalPlatform = process.platform;

    const setPlatform = (platform: NodeJS.Platform) => {
      Object.defineProperty(process, "platform", { value: platform });
    };

    afterEach(() => {
      setPlatform(originalPlatform);
    });

    it("should allow valid relative paths", () => {
      expect(() => validateSavePath("./diagrams/test.svg")).not.toThrow();
      expect(() => validateSavePath("docs/diagram.png")).not.toThrow();
      expect(() => validateSavePath("../output/diagram.pdf")).not.toThrow();
    });

    it("should allow valid absolute paths", () => {
      expect(() => validateSavePath("/tmp/diagram.svg")).not.toThrow();
      expect(() => validateSavePath("/home/user/diagrams/test.svg")).not.toThrow();
    });

    it("should reject paths with null bytes", () => {
      expect(() => validateSavePath("diagram\0.svg")).toThrow("Path contains null bytes");
      expect(() => validateSavePath("/tmp/\0file.svg")).toThrow("Path contains null bytes");
    });

    it("should allow paths in user directories", () => {
      expect(() => validateSavePath("/home/user/docs/diagram.svg")).not.toThrow();
      expect(() => validateSavePath("/Users/john/projects/diagram.svg")).not.toThrow();
    });

    it("should allow paths in tmp directory", () => {
      expect(() => validateSavePath("/tmp/diagram.svg")).not.toThrow();
      expect(() => validateSavePath("/var/tmp/test.svg")).not.toThrow();
    });

    it("should handle path traversal attempts in cwd", () => {
      // These should not throw - they resolve to valid paths
      expect(() => validateSavePath("../../diagram.svg")).not.toThrow();
      expect(() => validateSavePath("./../../output/test.svg")).not.toThrow();
    });

    describe("on Unix", () => {
      beforeEach(() => {
        setPlatform("linux");
      });

      it.each([
        "/etc/diagram.svg",
        "/bin/diagram.svg",
        "/sbin/diagram.svg",
        "/usr/bin/diagram.svg",
        "/usr/sbin/diagram.svg",
        "/boot/diagram.svg",
        "/sys/diagram.svg",
        "/proc/diagram.svg",
        "/etc/nested/dir/diagram.svg",
        "/etc",
      ])("should reject the system path %s", (savePath) => {
        expect(() => validateSavePath(savePath)).toThrow(SYSTEM_DIRECTORY_ERROR);
      });

      it("should normalize paths before validation", () => {
        expect(() => validateSavePath("/tmp/../etc/passwd")).toThrow(SYSTEM_DIRECTORY_ERROR);
      });

      it.each([
        "/etcetera/diagram.svg",
        "/binaries/diagram.svg",
        "/bootstrap/diagram.svg",
        "/system/diagram.svg",
        "/procedures/diagram.svg",
        "/usr/binary/diagram.svg",
      ])("should allow %s, which only shares a prefix with a system directory", (savePath) => {
        expect(() => validateSavePath(savePath)).not.toThrow();
      });
    });

    describe("on Windows", () => {
      beforeEach(() => {
        setPlatform("win32");
      });

      it.each([
        "C:\\Windows\\System32\\diagram.svg",
        "C:\\Program Files\\App\\diagram.svg",
        "C:\\Program Files (x86)\\App\\diagram.svg",
        "C:/Windows/diagram.svg",
        "C:\\Users\\..\\Windows\\diagram.svg",
        "C:\\Windows",
      ])("should reject the system path %s", (savePath) => {
        expect(() => validateSavePath(savePath)).toThrow(SYSTEM_DIRECTORY_ERROR);
      });

      it.each([
        "c:\\windows\\system32\\diagram.svg",
        "C:\\WINDOWS\\diagram.svg",
        "c:\\program files\\App\\diagram.svg",
      ])("should reject %s whatever the letter case", (savePath) => {
        expect(() => validateSavePath(savePath)).toThrow(SYSTEM_DIRECTORY_ERROR);
      });

      it.each([
        "C:\\Windows.old\\diagram.svg",
        "C:\\ProgramData\\diagram.svg",
        "C:\\Program Files Backup\\diagram.svg",
        "C:\\Users\\john\\diagram.svg",
        "D:\\projects\\diagram.svg",
      ])("should allow %s", (savePath) => {
        expect(() => validateSavePath(savePath)).not.toThrow();
      });
    });
  });

  describe("validateSaveExtension", () => {
    it.each([
      ["./docs/diagram.svg", "svg"],
      ["/tmp/diagram.png", "png"],
      ["diagram.pdf", "pdf"],
      ["diagram.SVG", "svg"],
      ["release.v2.svg", "svg"],
    ])("should accept %s for the %s format", (savePath, format) => {
      expect(() => validateSaveExtension(savePath, format)).not.toThrow();
    });

    it.each([
      ["./docs/diagram.png", "svg"],
      ["diagram.svg", "pdf"],
      ["diagram", "svg"],
      ["/home/user/.zshrc", "svg"],
      [".git/hooks/pre-commit", "svg"],
      ["diagram.svg.sh", "svg"],
      ["diagram.svg.", "svg"],
      ["svg", "svg"],
    ])("should reject %s for the %s format", (savePath, format) => {
      expect(() => validateSaveExtension(savePath, format)).toThrow(
        `Path must end with ".${format}"`
      );
    });
  });

  describe("validateBackground", () => {
    it("should accept CSS named colors", () => {
      expect(() => validateBackground("transparent")).not.toThrow();
      expect(() => validateBackground("white")).not.toThrow();
      expect(() => validateBackground("red")).not.toThrow();
      expect(() => validateBackground("lightblue")).not.toThrow();
    });

    it("should accept hex colors", () => {
      expect(() => validateBackground("#fff")).not.toThrow();
      expect(() => validateBackground("#F0F0F0")).not.toThrow();
      expect(() => validateBackground("#abcd")).not.toThrow();
      expect(() => validateBackground("#aabbccdd")).not.toThrow();
    });

    it("should accept rgb/rgba/hsl/hsla functions", () => {
      expect(() => validateBackground("rgb(255, 0, 0)")).not.toThrow();
      expect(() => validateBackground("rgba(0,0,0,0.5)")).not.toThrow();
      expect(() => validateBackground("hsl(120, 100%, 50%)")).not.toThrow();
      expect(() => validateBackground("hsla(120, 100%, 50%, 0.5)")).not.toThrow();
    });

    it("should reject empty or missing values", () => {
      expect(() => validateBackground("")).toThrow("Invalid background color");
      expect(() => validateBackground(undefined as unknown as string)).toThrow(
        "Invalid background color"
      );
    });

    it("should reject shell metacharacters", () => {
      // These matter because on Windows the child runs via `cmd.exe /c`.
      expect(() => validateBackground("red & calc.exe")).toThrow("Invalid background color");
      expect(() => validateBackground("red|calc.exe")).toThrow("Invalid background color");
      expect(() => validateBackground("%PATH%")).toThrow("Invalid background color");
      expect(() => validateBackground('white"')).toThrow("Invalid background color");
      expect(() => validateBackground("red;echo")).toThrow("Invalid background color");
      expect(() => validateBackground("white\ncalc")).toThrow("Invalid background color");
    });

    it("should reject malformed hex or function syntax", () => {
      expect(() => validateBackground("#zzz")).toThrow("Invalid background color");
      expect(() => validateBackground("#ff")).toThrow("Invalid background color");
      expect(() => validateBackground("rgb(255, 0, 0")).toThrow("Invalid background color");
      expect(() => validateBackground("javascript:alert(1)")).toThrow("Invalid background color");
    });
  });

  describe("validateTheme", () => {
    it("should accept allowed themes", () => {
      expect(() => validateTheme("default")).not.toThrow();
      expect(() => validateTheme("forest")).not.toThrow();
      expect(() => validateTheme("dark")).not.toThrow();
      expect(() => validateTheme("neutral")).not.toThrow();
    });

    it("should reject empty or missing values", () => {
      expect(() => validateTheme("")).toThrow("Invalid theme");
      expect(() => validateTheme(undefined as unknown as string)).toThrow("Invalid theme");
    });

    it("should reject shell metacharacters", () => {
      expect(() => validateTheme("default & calc.exe")).toThrow("Invalid theme");
      expect(() => validateTheme("dark|whoami")).toThrow("Invalid theme");
      expect(() => validateTheme("default && calc.exe")).toThrow("Invalid theme");
      expect(() => validateTheme("dark||whoami")).toThrow("Invalid theme");
      expect(() => validateTheme("default`whoami")).toThrow("Invalid theme");
    });

    it("should reject values outside the allowlist", () => {
      expect(() => validateTheme("cyberpunk")).toThrow("Invalid theme");
      expect(() => validateTheme("DARK")).toThrow("Invalid theme"); // case-sensitive
      expect(() => validateTheme("default ")).toThrow("Invalid theme"); // trailing space
    });
  });

  describe("validateFormat", () => {
    it("should accept allowed formats", () => {
      expect(() => validateFormat("svg")).not.toThrow();
      expect(() => validateFormat("png")).not.toThrow();
      expect(() => validateFormat("pdf")).not.toThrow();
    });

    it("should reject empty or missing values", () => {
      expect(() => validateFormat("")).toThrow("Invalid format");
      expect(() => validateFormat(undefined as unknown as string)).toThrow("Invalid format");
    });

    it("should reject shell metacharacters (Windows cmd.exe /c)", () => {
      // format builds the output path `diagram-<id>.<format>` → `cmd.exe /c`
      expect(() => validateFormat("svg & calc.exe")).toThrow("Invalid format");
      expect(() => validateFormat("png|whoami")).toThrow("Invalid format");
      expect(() => validateFormat("svg&&calc")).toThrow("Invalid format");
      expect(() => validateFormat("png`id")).toThrow("Invalid format");
    });

    it("should reject values outside the allowlist", () => {
      expect(() => validateFormat("jpg")).toThrow("Invalid format");
      expect(() => validateFormat("SVG")).toThrow("Invalid format"); // case-sensitive
      expect(() => validateFormat("svg ")).toThrow("Invalid format"); // trailing space
    });
  });

  describe("getChildProcessCwd", () => {
    it("should return the app directory and create it", async () => {
      await rm(getAppDir(), { recursive: true, force: true });

      const cwd = await getChildProcessCwd();

      expect(cwd).toBe(getAppDir());
      expect((await stat(cwd)).isDirectory()).toBe(true);
    });

    it("should not be the server's working directory", async () => {
      expect(await getChildProcessCwd()).not.toBe(process.cwd());
    });
  });

  describe("getOpenCommand", () => {
    const url = "http://localhost:3737/flow";
    const originalPlatform = process.platform;
    const originalSystemRoot = process.env.SystemRoot;
    const originalWindir = process.env.windir;

    const restoreEnv = (name: string, value: string | undefined) => {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    };

    afterEach(() => {
      Object.defineProperty(process, "platform", { value: originalPlatform });
      restoreEnv("SystemRoot", originalSystemRoot);
      restoreEnv("windir", originalWindir);
    });

    it("should use an absolute path to cmd.exe on Windows", () => {
      Object.defineProperty(process, "platform", { value: "win32" });
      process.env.SystemRoot = "D:\\WinNT";

      const { command, args } = getOpenCommand(url);

      expect(command).toBe("D:\\WinNT\\System32\\cmd.exe");
      expect(win32.isAbsolute(command)).toBe(true);
      expect(args).toEqual(["/c", "start", "", url]);
    });

    it("should fall back to the default Windows directory when SystemRoot is unset", () => {
      Object.defineProperty(process, "platform", { value: "win32" });
      delete process.env.SystemRoot;
      delete process.env.windir;

      expect(getOpenCommand(url).command).toBe("C:\\Windows\\System32\\cmd.exe");
    });

    it("should use open on macOS and xdg-open elsewhere", () => {
      Object.defineProperty(process, "platform", { value: "darwin" });
      expect(getOpenCommand(url)).toEqual({ command: "open", args: [url] });

      Object.defineProperty(process, "platform", { value: "linux" });
      expect(getOpenCommand(url)).toEqual({ command: "xdg-open", args: [url] });
    });
  });
});
