In detail:

- **#8042's MCP test follows #8391 (#8769):** a circuit made on the bench (`new_source` `node: 'bench'`) of a single
  Basys2 project whose folder is still empty is the bench's, with no HDL file (#8219); the test no longer expects a
  `src/c2.vhd` generated for it. Every refusal of a circuit into the Basys2's folder is unchanged.
