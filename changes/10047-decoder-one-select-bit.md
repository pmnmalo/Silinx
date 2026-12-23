In detail:

- **A DECODER of one select bit with bus pins (#10047):** its HDL took `A(0)` (`A[0]` in Verilog) of its one-bit pin `A`, a
  `std_logic`, which other tools refuse; it reads `A`.
