import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { existsSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const SERVER_ENTRY = join(REPO_ROOT, "build", "index.js");
const CLIENT_INFO = { name: "claude-mermaid-e2e", version: "0.0.0" };

export interface ToolResult {
  isError: boolean;
  text: string;
}

export interface ServerSession {
  callTool(name: string, args: Record<string, unknown>): Promise<ToolResult>;
  close(): Promise<void>;
}

export interface ServerOptions {
  /** Directory the server starts in, as the host's opened project would be. */
  cwd: string;
  /** Environment overrides on top of the current environment. */
  env?: Record<string, string>;
}

function currentEnv(): Record<string, string> {
  const entries = Object.entries(process.env).filter(
    (entry): entry is [string, string] => entry[1] !== undefined
  );
  return Object.fromEntries(entries);
}

/**
 * Starts the built server as a real child process and talks to it over stdio,
 * the way an MCP host does. Nothing is mocked: a render runs mermaid-cli and a
 * browser.
 */
export async function startServer(options: ServerOptions): Promise<ServerSession> {
  if (!existsSync(SERVER_ENTRY)) {
    throw new Error(`${SERVER_ENTRY} not found. Run "npm run build" before the e2e tests.`);
  }

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_ENTRY],
    cwd: options.cwd,
    env: { ...currentEnv(), ...options.env },
    stderr: "ignore",
  });
  const client = new Client(CLIENT_INFO);
  await client.connect(transport);

  return {
    async callTool(name, args) {
      const result = await client.callTool({ name, arguments: args });
      const content = (result.content ?? []) as Array<{ type: string; text?: string }>;
      return {
        isError: result.isError === true,
        text: content.map((item) => item.text ?? "").join("\n"),
      };
    },
    close: () => client.close(),
  };
}
