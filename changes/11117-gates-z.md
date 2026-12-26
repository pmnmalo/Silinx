In detail:

- **Verilog simulation: a `buf`, and any other gate, takes a `z` on an input as an `x` (#11117)**, as the standard's truth tables say; `buf` copied it to its output. The synthesis is the same.
