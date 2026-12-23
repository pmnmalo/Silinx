In short:

- The Spartan-3E's timing counts the wires of a net with many branches, and a carry out on `YB`, as ISE does.

In detail:

- **The driver's branches (#10074):** what they add to a wire has a ceiling (timing.js, `sourceMax`), but at a flip-flop's
  output, whose delay goes on growing. Fitted on ISE's delays of eight routed designs, checked on five others: the logic's
  wires go from 0.110 to 0.074 ns rms there. Test: fpga-timing.
- **A carry out on `YB` (#10132):** delays of its own (`Tcinyb`, `Tcyyb`), no longer those of `COUT`; `BY` to `COUT` on a SLICEL
  0.972 ns, 0.945 before. Test: fpga-slice-delays.
- **The wires of a block RAM's parity bits (#10074)** are of the classes `hard_out` and `hard_in`, as the data's: those out of it
  were 0.31 ns too long. Test: fpga-timing.
