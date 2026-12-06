In short:

- A device's Properties on the bench are simpler: its Name (its folder's), variant, language, USB and interfaces. Its top
  module is set by Set as Top Module, its constraints by I/O Pin Planning, its modules are its folder's and the Library's.

In detail:

- **A device's Properties on the bench (#7594, the maintainer's):** the Circuit editor's Properties of a board placed on
  the bench (web/js/circuit-node-props.js) no longer show Top module, Constraints file, Modules nor the Try it button
  (web/js/node-try-button.js removed; Try it stays on the device's row); Id is named Name (its value and its folder's
  renaming as before). A project that has them set keeps them (its part's `module`, `constraints`, `modules`), and the
  MCP's `edit_circuit` `set` still sets them. Tests: the UI test node-props (new, Portuguese; device-modules's replaced),
  node-try, chip-node, system-bench-only and system-node-constraints updated; mcp-system-folders.
