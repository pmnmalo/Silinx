In detail:

- **CLAUDE.md names the MCP's exceptions (#8960):** its rule "what the interface does, the MCP server does too" no
  longer says only the view stays out: it names the open editor's own editing and every exception of
  `core/mcp-parity.js` (trusting a project, Toolchain Settings, who the user is, the reports sent on GitHub, the update
  check, signing in to GitHub, Undo / Redo of a project command, where the browser edition keeps its projects), as
  `docs/user/en/ai-mcp.md` lists them; `test/mcp-parity.test.js` fails when an exception is added without its words in
  CLAUDE.md. No behaviour changes.
