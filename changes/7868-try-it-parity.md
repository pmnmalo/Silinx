In detail:

- **Try it on the Design pane's project and device rows has its MCP tool in the context menus' parity map (#7868):** the
  rows' Try it (the bench's run in place, #7785, and a device's on its board) maps to `try_it` in
  `core/mcp-parity-context.js`, which the nightly's mcp-parity-context UI test found missing.
