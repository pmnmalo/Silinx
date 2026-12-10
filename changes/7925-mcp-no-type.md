In short:

- **The MCP takes and says no project type:** `new_project`'s `start` only chooses what a new project begins with;
  `profile`, `kind`, `design_only` and `mode` are no arguments of any tool any more (no alias), and no tool says a start,
  a mode, a kind or a profile: what a project holds is its bench's devices.

In detail:

- **No project type in the MCP (Part of #7925, its A2c; the maintainer's decision):** the deprecated arguments of a
  project's type removed with no alias (server/mcp-aliases.js: its table empty, the mechanism kept for later renames):
  `new_project`'s `design_only`, `kind`, `profile` and `mode`, `new_project_from_example`'s and `list_examples`' `mode`,
  `set_design_properties`' `profile`, `kind` and `design_only` (its conversion of a project into a design and
  simulation one, server/mcp-design-only.js makeDesignProject, gone: a device is taken off its bench, `edit_circuit`, as
  the interface does), each an unknown argument now. No tool's data says a start, a mode, a kind or a profile:
  `new_project` (its text `Empty project 'p' made: no device on its bench`, its `devices`), `new_project_from_example`,
  a processor board's project, `list_projects` (a project of several devices: `on its bench F1, A1`, its parts), `project_info`,
  `list_examples` (its `starts` alone), `set_top` of a bench (core/project-mode.js startOf, unused, removed); a refusal names the start (`start multi: a new project
  begins with an empty bench; place its devices on it (edit_circuit add), not board, variant or language`). The skipped
  tests of `set_design_properties` `mode` removed (mcp-mode, mcp-processor, processor-shield). Tests: mcp-project-kind
  (rewritten: no such argument on any tool, nothing made; no type in any data; the examples by start), mcp-protocol (the
  alias mechanism on a table of its own, none left), mcp-project-start (what each start's project holds, its devices,
  no type; list_examples' mode unknown), and the MCP tests that made projects by the old names; the
  specification (PROJECT.md) and the user guide's MCP page.
