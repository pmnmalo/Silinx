In short:

- **Silinx HLS**: a pipelined loop that multiplies `float` values is no longer said not to fit a clock because of its multiplications.

In detail:

- Silinx HLS: the delay of a multiplication in a schedule is that of its operands' own widths (by the 17-bit limbs of the wider, and on the
  Artix-7 one block more when both are over 25 bits), not of the type C computes it in: a `float`'s 24 x 24 bits were counted as 128, twice
  the delay. Some designs take fewer cycles, none of the corpus more. Whether a function is combinational or sequential is chosen as
  before, so its ports stay those Vitis HLS makes (Fixes #10197).
