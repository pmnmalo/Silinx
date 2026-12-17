In short:

- SystemVerilog test benches' events: `e.triggered` and `->>`.

In detail:

- **SystemVerilog events (#8814, phase 3 of #8664, its first part):** `e.triggered`, true for the rest of its trigger's
  time step, so `wait (e.triggered)` does not miss a trigger in the same step; `->> e`, a trigger in the nonblocking
  region. An event assigned another or `null`, `->` or `.triggered` of a value, and `wait_order` are refused by name.
