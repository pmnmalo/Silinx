In detail:

- **The tests' helpers in one place (#10944):** the function that calls a tool of the MCP server is `test/mcp-tools.js`'s,
  the console's lines and its warnings and errors are read by `test/ui/console-helpers.js`, no longer copied from file to
  file; a test refuses a new copy. Nothing changes in use.
