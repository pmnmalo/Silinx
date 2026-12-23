In short:

- **VHDL: a `signed` with a string literal:** comparisons and arithmetic such as `c(3 downto 0) = "1000"`, `c < "11000"` or
  `c + "111"` gave a wrong result, in simulation and on the board, when the literal starts with 1. Silinx 16.0.3 has the
  fault.

In detail:

- **The sign of VHDL's literals, slices and concatenations (#9952):** beside a `signed`, a string literal is a `signed`, as
  numeric_std has it: it was read as unsigned, so that `=` was never true for one starting with 1, `<` and `>` compared
  with a positive number, and `+`, `-`, `*`, `/`, `rem`, `and` and `maximum` lost the sign. A slice of a `signed` whose
  bounds are signals (`c(i + 3 downto i)`) and a concatenation with a `signed` in it keep the sign too.
- **`micro80-fpga` (#9952):** its light8080's `DAA` gave A0 to A5 for an accumulator of 9A to 9F; it gives 00 to 05.
- **References made again (#9952):** micro80's netlist changes with its `DAA`: its Gowin bitstreams on the Tang Nano 9K and
  the Tang Primer 20K (Apicula 0.32's, the same as Silinx's), where the block ROM's hold warning no longer comes, 150
  slices on the Spartan-3E (147 before), 59 on the Spartan-6 (60), and its model's cells.
