In short:

- **A wrong circuit corrected:** a Verilog `case` with a choice for every value of a signed selector, written as plain numbers
  (`0`, `1`, `-1`, `-2`), could give a wrong circuit and a latch that is not in the source.

In detail:

- **A `case` of a signed selector narrower than its choices is written for Yosys at the selector's own width (#11876)**, without the
  choices that are none of its values. Extended with its sign to the choices' 32 bits, Yosys did not see that every value had its
  choice: it took the variable the `case` assigns for a latch, and what read that variable was wrong. The simulation was right.
