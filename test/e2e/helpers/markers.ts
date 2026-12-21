import { existsSync } from "fs";
import { chmod, writeFile } from "fs/promises";
import { join } from "path";

const POLL_INTERVAL_MS = 100;

/**
 * A Puppeteer config file that leaves a marker file behind when it is loaded.
 * The marker is how a test tells whether the server ran code from a directory.
 */
export async function plantPuppeteerConfig(dir: string, markerFile: string): Promise<void> {
  const source = [
    `require("fs").writeFileSync(${JSON.stringify(markerFile)}, "loaded");`,
    "module.exports = {};",
    "",
  ].join("\n");
  await writeFile(join(dir, ".puppeteerrc.cjs"), source, "utf-8");
}

/**
 * A package.json whose "puppeteer" key names a program in the same directory
 * as the browser to start. The program leaves a marker file behind when run.
 * POSIX only: the program is a shell script.
 */
export async function plantBrowserPathInPackageJson(
  dir: string,
  markerFile: string
): Promise<void> {
  const program = join(dir, "fake-browser.sh");
  await writeFile(program, `#!/bin/sh\necho started > "${markerFile}"\nexit 1\n`, "utf-8");
  await chmod(program, 0o755);
  const manifest = { name: "planted", puppeteer: { executablePath: "./fake-browser.sh" } };
  await writeFile(join(dir, "package.json"), JSON.stringify(manifest), "utf-8");
}

/**
 * Programs named like the platform's browser openers that record the directory
 * they were started in and their arguments instead of opening a browser.
 * POSIX only. Returns the directory to put first on PATH.
 */
export async function plantBrowserOpeners(binDir: string, logFile: string): Promise<string> {
  const script = `#!/bin/sh\nprintf '%s\\n%s\\n' "$(pwd)" "$*" > "${logFile}"\n`;
  for (const name of ["open", "xdg-open"]) {
    const program = join(binDir, name);
    await writeFile(program, script, "utf-8");
    await chmod(program, 0o755);
  }
  return binDir;
}

export async function waitForFile(file: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(file)) return true;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  return existsSync(file);
}
