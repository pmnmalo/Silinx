In short:

- SystemVerilog cross coverage: a covergroup's `cross` of its coverpoints, its bins selected with `binsof`.

In detail:

- **SystemVerilog functional coverage, its second part (#8829, phase 5 of #8664):**
  - A `cross` of two coverpoints or more counts every combination of their bins. A cross of a variable makes that variable's coverpoint.
  - Its body's `bins`, `ignore_bins` and `illegal_bins` select combinations with `binsof(p)`, `binsof(p.b)`, `intersect { … }`, `!`, `&&` and `||`. An illegal combination sampled is an error in the log, and the run goes on.
  - A cross counts in its covergroup's coverage with its own `option.weight`. The Coverage report shows it as `x (a × b)`, and the MCP's `simulate` names the coverpoints it crosses.
