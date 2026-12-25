In short:

- **SystemVerilog, an associative array printed**: `$display("%p", m)` writes its keys and values, `'{1:5, 3:7}`; it stopped the simulation.

In detail:

- **SystemVerilog, an associative array printed whole (#10563):** `$display`, `$write`, `$strobe`, `$monitor` and `$sformatf`, with `%p` or no
  format, write its keys and values in the keys' order, `'{"add":3, "sub":1}`; they stopped the simulation with an internal error.
