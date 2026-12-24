In detail:

- **A pull request's check runs the closest MCP tests of a widely used module (#10065):** when the tools that reach a changed
  module have more than 50 MCP tests, those named after a tool of the nearest modules, or after the module itself, are
  still run, at most 12 (`server/own-model.js`: `test/mcp-try-it.test.js`); before, none was.
