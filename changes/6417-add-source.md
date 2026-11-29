In short:

- **Add Source:** New Source and Import Source are one **Add Source…**: in the Project menu, the Design pane's menus,
  the command palette, and each device's row, whose [NEW] and [IMPORT] are now one [ADD SOURCE]. Its New Source tab
  creates a source as before; its Import Files tab copies files in, those the device takes only.

In detail:

- **New Source and Import Source merged into one Add Source (#6417):** web/js/new-source.js's dialog has a New Source
  tab (the types, the File Name and Location page, the wizards, the name and location check of core/ident.js) and an
  Import Files tab (the files picked, the device's kinds only, an FPGA's family's constraints, a Zynq PS row's ps/
  files, through the import gate: wizards.js importSources, Add Copy to Project's and Import Test Bench's too); a PIC24's
  or a System node's PS opens on Import Files alone. A device's or node's row has one [Add Source] tag; the Project
  menu, the project's, the module's and the tree's menus and the device's menu one Add Source…; the messages name it
  (Add Source ▸ Clock Manager, ▸ Block Memory, the PS Program, a processor board's starter, the hint of a missing
  module). The MCP's new_source and import_source unchanged, core/mcp-parity.js mapping Add Source… to both. Labels in
  Portuguese; the user guide names Add Source. Tests: UI device-source-tags (creating and importing on an FPGA project, a
  System's Arduino node, an Explorer 16/32 Board project; Portuguese), zynq-ps, new-source, projects, device-menu,
  tasks, app, mcp-parity, the menus' tests moved to Add Source; silinx, source-types, import-gate-coverage, mcp-processor,
  zynq-ps-compile.
