In detail:

- **VHDL: a real type or subtype keeps its range (#12175)**: of `subtype p is real range 0.5 to 1.0`, `p'left` was 63 and a signal of it began at
  0.0; both are 0.5. A real with no range begins at `real'left`, as the standard says. A value out of the range stops the simulation, and so does
  an INTEGER to a negative power, which was 0 with no message (#11973). `1.0e-20` is read exactly. Test: vhdl-real-ranges.
