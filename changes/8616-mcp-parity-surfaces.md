In detail:

- **The MCP parity guard walks the editors' toolbars, the Processes trees, the Parts panel and the Files page (#8616):**
  `core/mcp-parity-surfaces.js` maps every item of the drawing editors' toolbars and ⋮ menus (ASM chart, state diagram,
  Petri net, truth table, schematic, source, circuit, part, their Try it bars, ISim's), of the Processes trees (their
  processes, a process's menu, a hierarchy row's menu, in the Design page's views and the Implementation tab), of the
  Parts panel (a part package's ⋮ too) and of the Files page's menus to its MCP tools, or why it has none, or the open
  issue of its tool (`missing`): #8613, #8614, and the walk's own finds, a state diagram's Coding Style (#8642), a part
  package's Check and Try it (#8643) and View C Model (#8644). The UI test `mcp-parity-surfaces` walks them on lock-fpga,
  uart-two-fpga, uart-fpga-pico and regs-zynq and fails on an item not in the table; `test/mcp-parity-surfaces.test.js`
  checks every tool it names is the server's and every missing one names its issue.
