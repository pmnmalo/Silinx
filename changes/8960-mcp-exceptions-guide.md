In detail:

- **The MCP guide lists every exception (#8960):** `docs/user/en/ai-mcp.md` names what is the user's only, as
  `core/mcp-parity.js` has it: trusting a project, Toolchain Settings, who the user is, the GitHub reports, the update
  check, signing in to GitHub, Undo / Redo of a project command and where the browser edition keeps its projects, besides
  the view and the open editor's own editing; `test/mcp-parity.test.js` fails when an exception is added without its line
  in the guide. No behaviour changes.
