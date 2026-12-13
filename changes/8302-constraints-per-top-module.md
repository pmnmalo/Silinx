In short:

- **A constraints file per device and top module:** Set as Top Module switches the device's pins to its new top's
  file (`basys2/constraints/counter.ucf`), the other kept for when its module is the top again, so two boards sharing a
  Library top each keep their own pins; a project of before has its file renamed after its top as it opens; Remove and
  Delete Files of a module deletes its constraints files too.

In detail:

- **A constraints file per device and top module (#8302, phase 1):** `core/top-constraints.js`: an FPGA device's
  constraints file is `<its folder>/constraints/<its top><ext>`; Set as Top Module (the interface's, the MCP's `set_top`,
  a lone device's and a device's on a bench of several) records it on the device's part, a file named after no module
  renamed after the first top, said in the console; a project made from an example has its file named after its top, an
  example's link compared with it so named; a project of format 6 that opens has each device's file renamed after its top, once,
  its version kept first, and is written in format 7 (`core/project-open.js` constraintsStep, `core/project-migrations.js`
  projectV6toV7); Remove and Delete Files (the Design pane's, the MCP's
  `remove_from_project` with `files: delete`) deletes the module's constraints files too. The console's lines in
  Portuguese. Tests: `test/top-constraints.test.js`, `test/mcp-top-constraints.test.js`, `test/ui/top-constraints.test.js`,
  the tests of the examples' copies updated to their files' new names.
