In detail:

- **The docs and comments after the project model (#7737, from the 2026-12 compliance audit, #7720):** docs/PROJECT.md's
  Design pane (the project's row the bench's, #7642; the bench's own rows, #7575; the Library's row last and only with
  modules, #7516; one Remove, #7625; a drawing's signal renamed everywhere, #7644), its module names (unique in the whole
  project for now) and `GET /templates` (the examples' folders, gates-fpga …; the bare names still taken); the user's
  guide's ai-mcp.md names a bare chip's part (`chip:<part>-<package>`); the MCP server's instructions name
  `change_device`, `set_device_languages` and `rename_signal`; the comments of core/listed-code.js, module-moves.js,
  import-source.js, drawing-sync.js and web/js/design-modules.js say the code as it is. Tests: mcp-model-texts.
