In short:

- **VHDL: a `bit` or `bit_vector` with no initial value starts at '0' in the simulation**, not unknown: a test bench that
  leaves one undriven shows the design working.

In detail:

- **A VHDL `bit` or `bit_vector` with no initial value starts at '0' in the simulation, its type's first value (#10775):** a
  signal, a variable, a port, a record's field and an array's element started at `x`, which the type does not have. The
  circuits do not change: the synthesis still gives a register a power-up value only where one is written, as XST does on the
  Spartan-6 (on the Spartan-3E XST gives an internal signal's 0, #11567). A register with an asynchronous preset and no value
  written so starts at '0' in the simulation and at 1 in the circuit, until its preset or its first clock edge.
