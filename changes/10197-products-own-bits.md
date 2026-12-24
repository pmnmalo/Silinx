In short:

- **Silinx HLS**: a `double` multiplication takes fewer cycles, and a pipelined `float` one half the DSP blocks on the Artix-7.

In detail:

- Silinx HLS: a multiplication's operand masked to its low bits (`x & 0xffffff`), or an unsigned value's high ones (`x >> 32`), is taken as
  those bits, through the pipelines' registers too, where the synthesis no longer sees that the others are zero; a `float`'s two significands
  said to be 24 bits. A `double` multiplication on the Basys2's 4 multipliers: 72 cycles at 10 ns, not 86; 37 at 20 ns, not 50. Its
  multiplier blocks are counted 16, as the synthesis makes them, not 64 (part of #10197).
