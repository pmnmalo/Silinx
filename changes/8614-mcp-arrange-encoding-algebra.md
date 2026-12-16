In short:

- **AI assistants (MCP): Arrange, an ASM chart's Encoding and Algebra from Module:** an assistant arranges a state
  diagram or an ASM chart, sets an ASM chart's state encoding and fills a truth table from a combinational module,
  as the editors' toolbars and ⋮ menus do.

In detail:

- **The MCP's Arrange, ASM Encoding and Algebra from Module (#8614):** `set_fsm` gains the action `arrange` (a state
  diagram's or an ASM chart's Arrange, through `core/fsm.js` `arrangeFsm` and the new `core/asm-arrange.js`
  `arrangeAsm`, the editors' Arrange moved there), and its `encoding` takes an ASM chart (binary, gray, onehot, enum;
  the user's codes refused); `set_output_logic` gains `from_module` (Algebra from Module: `core/logic.js`
  `truthTableFromModule`, then `withModuleTable` and the console's line, `moduleTableText`, the editor's through
  them).
