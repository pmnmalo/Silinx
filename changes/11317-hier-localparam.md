In short:

- **Verilog**: a localparam of an instance is read by its hierarchical name, `u1.H`.

In detail:

- **Verilog: a localparam by its hierarchical name (#11317):** `u1.H`, `u1.v.H` and, in a generate block of the instance, `u1.g[1].H`, were "not declared"; the parameters and the signals of the instance were read.
