In short:

- **VHDL: a `real` with no first value is no longer 0.0 at the start: it is `real'left`, the least one, as the standard says. Give it one, `variable acc : real := 0.0;`.**

In detail:

- **VHDL: a real type or subtype keeps its range (#12175)**: of `subtype p is real range 0.5 to 1.0`, `p'left` was 63 and a signal of it began at
  0.0; both are 0.5. A real with no range begins at `real'left`, as the standard says; a time
  worked out from it stops the simulation, and the message says why. A value out of the range stops the simulation, and so does
  an INTEGER to a negative power, which was 0 with no message (#11973). `1.0e-20` is read exactly. Test: vhdl-real-ranges.
