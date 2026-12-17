In short:

- SystemVerilog test benches' program blocks.

In detail:

- **SystemVerilog program blocks (#8814, phase 3 of #8664, its third part):**
  - A program runs its `initial` blocks in the reactive region, after the design's time step has settled, so it reads a flip-flop's new value with no race.
  - The simulation finishes when every program's `initial` blocks have ended.
  - It is instantiated as a module or is a top of its own, interface ports included.
  - An `always` block or a module instance in it is an error, and synthesis refuses it.
  - Programs were refused as verification constructs before.
