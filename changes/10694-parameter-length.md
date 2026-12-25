In short:

- **VHDL:** a function or procedure given a slice whose length changes as the design runs, `f(c(k downto 0))`, now knows
  that length: `v'length`, `v'range`, `v'left` and what it makes of `v` were those of the whole of `c`, in the simulation and on
  the board, with no message. Silinx 16.0.3 has the fault.

In detail:

- **A subprogram's parameter given a slice of a run-time length (#10694)** has the slice's length and bounds: its
  attributes, its indexes, loops over its range, comparisons, concatenations and what the function returns of it. Where the
  body needs the length as a constant, the synthesis makes it once for each length.
