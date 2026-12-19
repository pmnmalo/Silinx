In detail:

- **list_projects names a bench's devices by their names (#8950):** its line says `on its bench basys2, uno` (each
  device's name, its node's and its folder's: its part's label, else its id), where it said the parts' ids (`F1, A1`),
  as the rest of the MCP and the interface's "Project opened (on its bench: …)" name them; `list_projects`' and
  `project_info`'s `devices` give each its `name` beside its part's `id`. Tests: mcp-project-shapes, mcp,
  mcp-design-only.
