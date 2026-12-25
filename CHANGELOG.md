# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- `mermaid_save` requires `save_path` to end with the extension of the saved format (`.svg`, `.png` or `.pdf`) and reports an error otherwise. Before, any file name was written as given, so `diagram.png` saved without `format: "png"` held an SVG, and a save could replace a file of another kind (#259)

### Fixed

- The check that refuses a save into a system directory compares whole path segments and ignores letter case on Windows. `/etcetera/diagram.svg` and `C:\Windows.old\diagram.svg` are no longer refused, and `c:\windows\diagram.svg` now is (#259)

### Added

- `SECURITY.md` describes the security model and how to report a vulnerability (#259)

## [1.8.1] - 2026-12-21

### Security

- Child processes now run from the app directory (`~/.config/claude-mermaid`) instead of the directory the server was started in, so nothing in the project being worked on is picked up when rendering or opening the preview (#247, GHSA-7fh6-6w49-67m4):
  - Puppeteer no longer loads a configuration file (`.puppeteerrc.cjs`, a `"puppeteer"` key in `package.json` and others) from the project. Set `PUPPETEER_EXECUTABLE_PATH`, or keep a Puppeteer configuration file in your home directory, to point at a custom browser
  - On Windows the browser is opened with the full path to `cmd.exe`, so a `cmd.exe` in the project is never run
- Each render now uses its own temp directory, readable by the current user only and removed afterwards, instead of the fixed `claude-mermaid` directory under the system temp directory. On a shared Linux machine another user could create that directory first to read diagrams, replace a rendered diagram, or make a render overwrite a file through a link (#248)

### Fixed

- The published package no longer contains six unused files left over from an earlier build. The build now starts from an empty `build` directory

## [1.8.0] - 2026-11-21

### Added

- Artifact mode: `mermaid_preview` accepts `mode: "artifact"` to write a self-contained HTML page for publishing as a Claude artifact instead of starting the local live server. Ask for an artifact in plain words and the agent picks the mode, or set `CLAUDE_MERMAID_PREVIEW=artifact` to make it the default (#184)
- Nodes with a link (`click NodeId "URL"`) show an underlined label in the preview (#234)

### Fixed

- Node links (`click NodeId "URL"`) are clickable in the live preview and on the artifact page, and open in a new tab. Drag-to-pan still starts from anywhere, including linked nodes (#234)
- A right-click on the diagram no longer leaves it stuck in pan mode (#234)

## [1.7.0] - 2026-10-22

### Changed

- Upgrade `@mermaid-js/mermaid-cli` to v12, which renders with Mermaid v12 and lays out flowchart, state and class diagrams with ELK by default. Node.js 22.13 or later is required; Node 20 is end of life and no longer supported (#219)
- Add a `size` option to `mermaid_preview`, the maximum width or height in pixels, following the mermaid-cli v12 `--size` flag. `width` and `height` are deprecated; when given without `size`, the larger value is used as `size`, and options saved by earlier versions are migrated the same way (#219)
- The `mermaid-diagrams` skill also loads when a Mermaid block in a Markdown file is written, edited, restyled, or reviewed, and gains a short section on diagrams in Markdown files (#217)

### Security

- Resolve `katex` to 0.18.2 or later to address GHSA-238p-pmpm-9mq7 (#219)

### Fixed

- The skill's `allowed-tools` now also lists the tool names Claude Code gives the MCP server when it is installed as a plugin (`mcp__plugin_claude-mermaid_mermaid__*`) (#217)

## [1.6.6] - 2026-09-28

### Security

- Validate theme, format, width, height and scale before rendering to prevent command injection via `cmd.exe /c` on Windows; re-render paths (`mermaid_save`, `/export/`) are validated too (#179)
- Rendering no longer goes through a shell on Windows (#198)
- Dropped the vulnerable `extract-zip` by moving to `puppeteer` 25 (#177)
- Patched transitive advisories in `qs`, `fast-uri`, `hono`, and `postcss-selector-parser`

### Fixed

- Rendering failed with `unknown option '-w'` after mermaid-cli 12 was released. The server now runs the mermaid-cli installed with claude-mermaid instead of fetching the latest one with npx (#198)

### Changed

- The first render no longer downloads mermaid-cli (#198)
- Bumped `@mermaid-js/mermaid-cli` to 11.17.0
- Bumped `pako` to 3.0.2
- Bumped `ws` to 8.21.3
- Bumped development tooling to `@types/node` 26.6.1, `@types/pako` 3.0.0, Prettier 3.9.8, and Vitest 4.1.11

## [1.6.5] - 2026-08-08

### Security

- Validate diagram ID in `/view/` route to prevent path traversal in `handleViewRequest` (#136)
- Restricted CI `GITHUB_TOKEN` to `contents: read` (#137)
- Patched transitive advisories in `dompurify`, `hono`, `@hono/node-server`, `mermaid`, `nanoid`, `js-yaml`, `postcss`, `fast-uri`, `ip-address`, and `body-parser`

### Added

- Project website served via GitHub Pages
- `llms.txt` and a Markdown version of the website for AI agents

### Fixed

- Mobile layout on the project landing page (#155)

### Changed

- Bumped `pako` to 3.0.1
- Bumped `@mermaid-js/mermaid-cli` to 11.16.0
- Bumped `@modelcontextprotocol/sdk` to 1.30.0
- Bumped `ws` to 8.21.1
- Bumped development tooling to TypeScript 7.0.2, `@types/node` 26.1.2, Prettier 3.9.6, and Vitest 4.1.10

## [1.6.4] - 2026-05-28

### Security

- Bind live reload server to `127.0.0.1` to prevent LAN exposure of the unauthenticated gallery and `DELETE /api/diagrams` endpoint (#135)
- Bumped `qs` transitive dependency to 6.15.2

### Fixed

- Windows browser-open crash (`spawn start ENOENT`) in MCP and `--serve` paths (#130)

### Changed

- Bumped `@mermaid-js/mermaid-cli` to 11.15.0
- Bumped `ws` to 8.21.0
- Normalized `package.json` bin path and repository URL

## [1.6.3] - 2026-05-16

### Fixed

- Invoke `npx` through `cmd.exe /c` on Windows to avoid spawn failures

### Changed

- Bumped `@mermaid-js/mermaid-cli` to 11.14.0
- Various dependency and security updates

## [1.6.2] - 2026-03-19

### Fixed

- Use non-blocking spawn for browser open to prevent CLI freezing on WSL2

## [1.6.1] - 2026-03-11

### Fixed

- Propagate mermaid-cli stderr in rendering errors for better error messages

### Changed

- Improved test structure and coverage

## [1.6.0] - 2026-03-05

### Added

- Zoom controls in diagram preview (scroll wheel, +/- buttons, zoom level indicator)
- Touch support for panning diagrams on mobile devices

### Fixed

- Improved mobile layout for diagram preview (responsive status bar, better diagram sizing)
- Gallery card actions now visible on touch devices without hover

### Removed

- Automatic diagram removal functionality

## [1.5.0] - 2026-02-24

### Added

- Simple server mode to browse and manage diagrams without Claude (`npx claude-mermaid serve`)

### Fixed

- Fixed PNG export failing with "tainted canvas" SecurityError by rendering PNG server-side via mermaid-cli instead of using browser canvas conversion

## [1.4.0] - 2026-02-04

### Added

- Export diagrams directly from browser preview (SVG and PNG)

## [1.3.0] - 2025-11-25

### Added

- Diagram gallery
- Ability to delete a diagram

### Fixed

- Fixed "could not determine executable to run" error when mermaid-cli is not installed globally by using the scoped package name `@mermaid-js/mermaid-cli` instead of `mmdc`

## [1.2.0] - 2025-11-01

### Added

- Claude plugin system support for easy installation via `/plugin install`
- Ability to open diagrams in Mermaid Live Editor

## [1.1.1] - 2025-10-03

### Security

- Added path traversal validation to prevent directory traversal attacks
- Implemented safe path resolution for file operations
- Enhanced input sanitization for file paths

## [1.1.0] - 2025-10-02

### Added

- `-v` and `--version` CLI flags to display version
- Theme support (`default`, `forest`, `dark`, `neutral`)
- Custom background color support (transparent, custom colors)
- Configurable diagram dimensions (`width`, `height`) and scale factor
- Live reload mode with automatic diagram refresh via WebSocket
- Default save location changed to `~/.config/claude-mermaid/`
- Interactive diagram preview with drag-to-pan functionality
- Reset position button (⊙) to recenter dragged diagrams
- Static view mode for `/view/` routes without live reload
- Browser native zoom support (pinch-to-zoom and Ctrl/Cmd + +/-)

### Changed

- Replaced custom zoom controls with native browser zoom
- Improved diagram fitting to automatically scale to viewport
- Status bar now shows "Static View" for non-live preview pages
- Removed scrollbars from preview (clean viewport with drag-to-pan)

## [1.0.1] - 2025-09-30

### Added

- Documentation for global MCP server installation using `--scope user` flag

### Fixed

- NPM package now excludes unnecessary files (src, assets, config files)

## [1.0.0] - 2025-09-30

### Added

- Initial release of Claude Mermaid MCP Server
- Preview Mermaid diagrams directly in Claude Code
- Support for multiple output formats (PNG, SVG, PDF)
- Browser mode with HTML wrapper for diagram viewing
- Automatic diagram rendering and opening in default viewer
- Command-line tool for MCP integration
- Test coverage for core functionality
