In short:

- In VHDL, a function that returns the string `"1"` or `"01"` no longer gives `"0"`, in the simulation and in the circuit.

In detail:

- **VHDL: a function that returns the string `"1"` or `"01"` (#12270)** gave `"0"`, in the simulation and in the circuit, with no message: a literal of characters that `std_logic`
  has too was read as bits, alone, joined to another or qualified, `string'("1")`. Test: vhdl-string-returned-literal.
