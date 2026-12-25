/**
 * Application-wide constants
 * Centralizes all magic strings and numbers for maintainability
 */

// ===== Application Configuration =====
export const APP_NAME = "claude-mermaid";

// ===== Server Configuration =====
export const SERVER_PORT_START = 3737;
export const SERVER_PORT_END = 3747;
// Bind to loopback only — this is a local developer tool with no auth,
// and binding to all interfaces would expose the unauthenticated
// gallery + DELETE /api/diagrams endpoints to anyone on the LAN.
export const SERVER_HOST = "127.0.0.1";

// ===== File Names =====
export const FILE_NAMES = {
  DIAGRAM_SOURCE: "diagram.mmd",
  DIAGRAM_OPTIONS: "options.json",
  DIAGRAM_SVG: "diagram.svg",
  DIAGRAM_PNG: "diagram.png",
  DIAGRAM_PDF: "diagram.pdf",
  ARTIFACT_PAGE: "artifact.html",
} as const;

// ===== Directory Names =====
export const DIR_NAMES = {
  LIVE: "live",
  LOGS: "logs",
  PREVIEW: "preview",
} as const;

// Prefix of the per-render directory created under the system temp directory
export const RENDER_TEMP_DIR_PREFIX = "claude-mermaid-";

// ===== Template Files =====
export const TEMPLATE_FILES = {
  LAYOUT: "layout.html",
  GALLERY: "gallery.html",
  DIAGRAM: "template.html",
} as const;

// ===== Static Asset Files =====
export const ASSET_FILES = {
  STYLE: "style.css",
  SHARED_STYLE: "shared.css",
  GALLERY_STYLE: "gallery.css",
  SCRIPT: "script.js",
  VIEWER_SCRIPT: "viewer.js",
  GALLERY_SCRIPT: "gallery.js",
  FAVICON: "favicon.svg",
} as const;

// ===== HTTP Routes =====
export const ROUTES = {
  ROOT: "/",
  GALLERY: "/",
  API_DIAGRAMS: "/api/diagrams",
  API_DIAGRAM_DELETE: "/api/diagrams/", // + :id
  VIEW: "/view/",
  EXPORT: "/export/",
  MERMAID_LIVE: "/mermaid-live/",
  FAVICON_SVG: "/favicon.svg",
  FAVICON_ICO: "/favicon.ico",
  STYLE: "/style.css",
  SHARED_STYLE: "/shared.css",
  GALLERY_STYLE: "/gallery.css",
  SCRIPT: "/script.js",
  VIEWER_SCRIPT: "/viewer.js",
  GALLERY_SCRIPT: "/gallery.js",
} as const;

// ===== HTTP Headers =====
export const CONTENT_TYPES = {
  HTML: "text/html",
  CSS: "text/css",
  JAVASCRIPT: "application/javascript",
  JSON: "application/json",
  SVG: "image/svg+xml",
  PNG: "image/png",
  PLAIN: "text/plain",
} as const;

export const CACHE_CONTROL = {
  NO_STORE: "no-store",
  PUBLIC_24H: "public, max-age=86400",
} as const;

// Content Security Policy
// - default-src 'none': Deny all by default
// - script-src 'self': Only allow scripts from same origin
// - style-src 'self' 'unsafe-inline': Allow CSS from same origin and inline styles
// - img-src 'self' data: blob:: Allow images from same origin, data URIs, and blob URLs (for PNG export)
// - connect-src 'self' ws://localhost:*: Allow WebSocket connections
export const CSP_HEADER =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' ws://localhost:*";

// ===== Validation Patterns =====
export const PREVIEW_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export const BACKGROUND_REGEX =
  /^(?:[a-zA-Z]+|#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\(\s*[0-9.,%\s]+\s*\))$/;

// ===== System Paths =====
// Directories a save is refused in. The list catches mistakes and is not a
// security boundary: the operating system decides what the user can write.
export const UNIX_SYSTEM_PATHS = [
  "/etc",
  "/bin",
  "/sbin",
  "/usr/bin",
  "/usr/sbin",
  "/boot",
  "/sys",
  "/proc",
] as const;

export const WINDOWS_SYSTEM_PATHS = [
  "C:\\Windows",
  "C:\\Program Files",
  "C:\\Program Files (x86)",
] as const;

// ===== WebSocket Messages =====
export const WS_MESSAGES = {
  RELOAD: "reload",
} as const;

// ===== Template Placeholders =====
export const TEMPLATE_VARS = {
  CONTENT: "{{CONTENT}}",
  NAV: "{{NAV}}",
  FOOTER: "{{FOOTER}}",
  DIAGRAM_ID: "{{DIAGRAM_ID}}",
  PORT: "{{PORT}}",
  BACKGROUND: "{{BACKGROUND}}",
  TIMESTAMP: "{{TIMESTAMP}}",
  LIVE_ENABLED: "{{LIVE_ENABLED}}",
  PAGE_TITLE: "{{PAGE_TITLE}}",
  PAGE_SCRIPTS: "{{PAGE_SCRIPTS}}",
  PAGE_STYLES: "{{PAGE_STYLES}}",
} as const;

// ===== Diagram Options Defaults =====
export const DEFAULT_DIAGRAM_OPTIONS = {
  theme: "default",
  background: "white",
  size: 800,
  scale: 2,
} as const;

// ===== Diagram Formats =====
export const DIAGRAM_FORMATS = {
  SVG: "svg",
  PNG: "png",
  PDF: "pdf",
} as const;

export type DiagramFormat = (typeof DIAGRAM_FORMATS)[keyof typeof DIAGRAM_FORMATS];

export const DEFAULT_FORMAT: DiagramFormat = DIAGRAM_FORMATS.SVG;
export const ALLOWED_FORMATS: readonly DiagramFormat[] = Object.values(DIAGRAM_FORMATS);
export const ALLOWED_THEMES = ["default", "forest", "dark", "neutral"] as const;
export const PREVIEW_MODE = {
  LIVE: "live",
  ARTIFACT: "artifact",
} as const;
export type PreviewMode = (typeof PREVIEW_MODE)[keyof typeof PREVIEW_MODE];
export const PREVIEW_MODES: readonly PreviewMode[] = Object.values(PREVIEW_MODE);
export const DEFAULT_PREVIEW_MODE: PreviewMode = PREVIEW_MODE.LIVE;
