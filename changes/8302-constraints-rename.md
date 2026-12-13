In detail:

- **A module's constraints file renamed with it (#8302, phase 3):** Rename of a module (the interface's, the MCP's
  `rename_module`, `core/rename-module.js`) renames each device's `<folder>/constraints/<module>.<ext>` with it, the
  bench's parts and the project's description that name it following, said among its moves. The stopwatch's guided lab
  names its file `constraints/stopwatch.ucf`, as its project's now is. docs/PROJECT.md and the user guide state it.
  Tests: `test/mcp-top-constraints.test.js`, `test/ui/top-constraints.test.js`.
