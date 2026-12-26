In detail:

- **The weak bits (`h`) of a value (#11178)** pass through `concat`, `repl` and a sign-extending `resize`, and through VHDL's shifts by `moved`. Verilog's concatenations carry `vl` and drop them, as before.
