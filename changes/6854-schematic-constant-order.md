In short:

- A schematic's CONSTANT whose Value is a row of 0s and 1s with no prefix, 1010 in 4 bits, is decimal, as the palette
  says: Check now warns that it is read as decimal and says to write 0b1010 for binary.
- An output typed with a range that is ascending or does not start at 0, `std_logic_vector(0 to 3)`, gets the same bit on
  the same pin in VHDL and in Verilog.

In detail:

- **A CONSTANT's binary-looking Value said decimal (#6854):** a Value of 0s and 1s with no prefix that has as many
  digits as the width, or does not fit in it, gets a warning on the constant in both languages (`K1: constant value
  '1010' is decimal 1010, "0010" in 4 bits; for binary write 0b1010`). Before, 1010 in 4 bits became 0010 with no
  message. The CONSTANT's datasheet (`symbol_info`) says the Value is decimal with no prefix. The value itself is read
  as before, so no saved schematic changes.
- **An I/O marker's typed range in both languages (#6854):** an I/O marker typed in one language and generated in the
  other keeps its range as written. `std_logic_vector(0 to 3)` is `[0:3]` in Verilog, `(1 to 4)` is `[1:4]`, `(4 downto 1)`
  is `[4:1]`, and `[0:3]` is `std_logic_vector(0 to 3)` in VHDL. Before, the other language took `[3:0]` or `(3 downto 0)`,
  so a constant's first bit reached y(0) in VHDL and y[3] in Verilog.
- **check_drawing checks a schematic (#6854):** as its editor's Check does, with the netlist's problems and the HDL
  generation's. Before, it sent schematics to check_syntax, which needs a top module.
  Tests: `schdoc-constant-order` (new: both cases generated and simulated in VHDL and Verilog, with their exact warnings;
  fails on the old code), `mcp-check` (a schematic's Check, the gates example's clean), UI `sch-constant-value` (new: the
  console's warning on Check).
