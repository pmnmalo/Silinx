In detail:

- **#8042's MCP test follows #8391 (#8769):** a circuit made on the bench (`new_source` `node: 'bench'`) of a single
  Basys2 project whose folder is still empty is the bench's, with no HDL file (#8219); the test no longer expects a
  `src/c2.vhd` generated for it. Every refusal of a circuit into the Basys2's folder is unchanged.
- **A circuit's ICs no modules of the project: tested in the Library (#8776):** `test/circuit-modules.test.js` made its
  circuit on the bench of a single Basys2 project, whose root's `src/` was taken for the Basys2's, and read its HDL file
  `src/disp.vhd`; the bench's circuit has none since #8391 (#8219). It makes it in the Library (`lib/disp.vhd`, its test
  bench `lib/sim/tb_disp.vhd`, a name of its ICs refused as a Library module's).
