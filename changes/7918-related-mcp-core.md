In detail:

- **related-tests: a core module's MCP tests (#7918):** a changed module selects the MCP tests of the tools whose modules
  (server/mcp*.js) import it, at any depth, the walk stopping at each tool module, as #5951 selects a tool module's own
  (the MCP tests that call one of its tools by name, the other unit tests that call one through a helper); at most 50
  (`MCP_TOOL_TESTS`): more, a module the whole server imports through server/projects.js (core/project-open.js reaches
  50 of the 51 tool modules), is the nightly's. core/device-change-apply.js now selects test/mcp-device-change.test.js.
  CLAUDE.md's Integration says it.
