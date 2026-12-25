In short:

- **VHDL:** a function that calls itself and returns vectors of different lengths (`return v(n downto n) & f(v, n - 1);`) gives
  the right value. It gave a wrong one with no message, and its synthesis failed with `wasm trap: out of bounds memory access`.
  Silinx 16.0.3 has the fault.

In detail:

- **A function that calls itself (#10695):** made once for each value of its integer arguments, up to 128, in the simulation and
  in the synthesis, which now takes one whose number of turns is a signal's. When the number cannot be told, a warning
  where the value may be wrong; and if Yosys crashes on it, the function's name and line.
- **One whose last turn returns from an `if` with no `else` (#10811):** synthesized, as with an `else`.
