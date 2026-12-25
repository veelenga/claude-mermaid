# Security Policy

## Supported versions

Security fixes are released for the latest version of `claude-mermaid` on npm.

## Reporting a vulnerability

Report privately through [GitHub Security Advisories](https://github.com/veelenga/claude-mermaid/security/advisories/new). Please do not open a public issue.

A report needs enough detail to reproduce the problem:

- the affected version and platform
- the tool call or HTTP request, with its arguments
- what happened and what you expected instead, for example the file that ends up written outside the expected location

A report without a reproduction is closed until one is provided.

## Security model

`claude-mermaid` runs on your machine as a local MCP server. Your MCP client starts it, and it has the permissions of your user. The client decides which tool calls run, and its permission prompt is where a call is approved or refused.

- **`mermaid_preview`** writes only inside the app directory (`~/.config/claude-mermaid`, or under `XDG_CONFIG_HOME` when it is set). `preview_id` is limited to letters, digits, `-` and `_`, and `format` and `theme` come from fixed lists.
- **`mermaid_save`** copies a rendered diagram to the path the caller gives. By design it can write anywhere your user can. Two checks catch mistakes: the path must end with the extension of the saved format, and a save into a well-known system directory is refused. Neither check is a security boundary: links are not resolved and the list of directories is not exhaustive.
- **The live preview server** listens on `127.0.0.1` only.
- **Rendering** starts Mermaid CLI and a headless browser from the app directory, not from the project being worked on. Each render uses its own temp directory, readable by the current user only.

### Out of scope

- `mermaid_save` writing to a path the current user is allowed to write to
- Anything that needs an attacker who already runs code as the current user
