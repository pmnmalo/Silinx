In short:

- **Project Properties**, from the project's right-click menu in the Design pane (where it replaces Design Properties) and
  from the Project menu: the project's name and its mode (Circuit, Board, System). **Design Properties** are the device's:
  its board, family, part, package, speed, toolchain and Preferred Language. The device's row in the Design pane no
  longer has I/O Pin Planning (the Processes' User Constraints and the Tasks' trees have it).

In detail:

- **Project Properties out of Design Properties (#6808):** `web/js/project-properties.js`: the Name (renamed as Rename
  Project… does, `web/js/project-rename.js` `renameRefusal` and `renameOpenProject`, a name refused said under it) and
  the Project Mode (`web/js/mode-change-ui.js` `modeField`, Change Mode…'s plan; Circuit → Board its board). Design
  Properties (`web/js/wizards.js` `projectProperties`) keeps the device's fields; a project with no FPGA of its own says
  so in the console. The device's row shows Design Properties… for an FPGA alone. Design Properties is "Propriedades do
  Desenho" in Portuguese, Project Properties "Propriedades do Projeto". The refusals that named "Design Properties'
  Project Mode" name Project Properties'. The Design pane's device rows (a System's nodes too) no longer list I/O Pin
  Planning (`web/js/device-menu.js` `deviceItems` `pins`). MCP: `set_project_properties` (name, mode), through
  `rename_project`'s and `set_design_properties` mode's functions. Docs. Tests: mcp-project-properties, mcp-sets,
  mcp-modules; UI project-properties, design-properties-mode, design-only, device-menu, i18n-user-names.
