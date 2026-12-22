In detail:

- **The MCP's `place_instance` finds a drawing's module on the bench (#9217):** a truth table, a Boolean algebra, a
  state diagram, an ASM chart, a Petri net or another schematic with no HDL file has its module read from the
  HDL made in memory, as the Symbols palette does; `read_symbol`, `edit_symbol`, `update_symbols` and
  `symbol_info` find it too, and `check_drawing` of a schematic that holds it.
