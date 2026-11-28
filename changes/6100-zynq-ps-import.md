In short:

- A Zynq's PS row in the Design pane has its own [Import]: a PS program's C, headers, assembly and linker script copied
  into its ps/ (a Board project's [New] too: New Source's PS Program).

In detail:

- **Import Source into a Zynq PS's ps/ (#6100):** the PS (Cortex-A9) row's [Import] takes what Compile PS Program builds
  (`.c`, `.h`, `.s`, `.S`, `.ld`: `core/zynq-ps.js` PS_IMPORTS, psImportRefusal), into the Board project's `ps/` or the
  System node's `<id>/ps/`; a Board project's first `.c` becomes its PS program when it has none, as New Source's PS
  Program. A Board project's PS row has a [New] too (New Source, its PS Program chosen); a System node's PS program stays
  its Properties'. The MCP's `import_source` takes `ps` (refused on a board with no PS). Before, these files went to src/
  or were refused.
