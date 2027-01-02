In detail:

- **The VHDL made from a schematic, a truth table and a circuit has no character outside ISO 8859-1 (#11978)**, which VHDL-93 refuses in a
  comment too, so GHDL `--std=93` reads it: `:` for the long dash of the first line, `sum of m(1, 2)` for a table's minterms, `-` for a
  rail's minus, `/CLR` for an overlined name. The examples' files are made again. Test: generated-hdl-latin1.
