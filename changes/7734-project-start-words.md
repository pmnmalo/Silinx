In detail:

- **What a project is, in the MCP's outputs as New Project says it (#7734, after #6906):** `project_info`, `list_projects`,
  `new_project` and `new_project_from_example` give `start` (`circuit`, `single` or `multi`, the words `new_project`
  takes), and `list_examples` each example's `starts` (core/project-mode.js startOf); their `mode` and `modes`
  (`circuit`, `board`, `system`) are kept beside them as the deprecated names. `new_project`'s Circuit project is said as
  one ("Empty Circuit project …", not "Empty Digital Logic project"), and `list_examples`' empty answer names the start.
  The docs (PROJECT.md, SYSTEMS.md, the user's guide's modes.md and ai-mcp.md) and the comments that still spoke of modes
  and of the Project menu's Change Mode… say what a project starts with and what its bench holds. Tests:
  mcp-project-start (new).
