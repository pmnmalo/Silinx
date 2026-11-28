In short:

- The MCP server lists its core tools first (the projects, their files, Check Syntax, simulate, the processes, the
  reports); `tool_sets` lists the other sets and enables them. A client that does not follow a changed list starts the
  server with `SILINX_MCP_TOOLS=all`.

In detail:

- **The MCP's tool sets (Fixes #5520):** every tool is in one of 13 sets (server/mcp-sets.js): core, files, wizards,
  drawings, schematic, circuits, system, verify, board, git, sharing, versions, teaching. A session's tools/list holds
  the core set, 17 tools and 22 KB (122 KB with every set). `tool_sets` lists the sets, their tools and which are
  enabled, enables sets (`enable: ["git"]`, `["all"]`) and leaves them out again (`disable`, never core). The server
  declares `tools.listChanged` and sends `notifications/tools/list_changed` when a call changed the list, as the MCP
  specification's tools section says. `SILINX_MCP_TOOLS` (`all`, or the sets' names by commas) gives the sets a session
  starts with, for a client that does not follow list_changed; an unknown name is said on stderr. A call of a tool
  whose set is not enabled, by its name or a family's old one, is refused (-32602) with the set to enable. A call with no
  session (server/mcp.js `handle` without a state) has every set. `LIST_MAX` is now the default list's budget; each set
  has its own, `SET_MAX` (24 KB). Tests: mcp-sets (new: every tool in one set, a session's list, a tool refused then
  enabled and left out again, the notification once per change, SILINX_MCP_TOOLS, no session), mcp-tools-size (the
  default list, each set), mcp (the handshake: the core set, then every set), mcp-serve, mcp-modules; docs (ai-mcp in
  English and Portuguese, `silinx help`).
