In short:

- **A VHDL function given a character, `to_slv('A')`, has the character, in the circuit too: it had 0.**

In detail:

- **A character literal given to a VHDL function's or procedure's `character` parameter is the character (#12088)**, in the simulation and in
  the circuit: `slv('A')`, a function that gives the 8 bits of a `character`, was 0 with no message, or stopped the simulation with an
  internal error, where a constant or a variable that holds `'A'` was right. The same of `character'('A')`, of a digit, of a
  literal given to a `character` generic or port, and of a parameter whose type is an enumeration of the design with such literals. Test: vhdl-character-argument.
