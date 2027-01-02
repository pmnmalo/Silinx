In short:

- In VHDL, a function that returns the string `"1"` or `"01"` no longer gives `"0"`, in the simulation and in the circuit.

In detail:

- **VHDL: a string that a function returns has its value's bounds (#12196)**: with `return string` the result was numbered from 1, so a parameter given
  `same(s(3 to 5))` read `x'left` as 1 and another character at `x(3)`, with no message. Its direction is the value's too, whichever the function returns. Test: vhdl-string-result.
- **VHDL: a function that returns the string `"1"` or `"01"` (#12270)** gave `"0"`, in the simulation and in the circuit, with no message: the literal was read as bits. Test: vhdl-string-result.
