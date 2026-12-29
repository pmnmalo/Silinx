In short:

- **Silinx HLS: `UNROLL` with no factor also works on a loop that accesses a memory:** `b[i] = a[i] + 1` over 16 elements takes 11
  cycles, and took 67. When the loop would not fit the device, or gains nothing, a message and the report say why.

In detail:

- **A loop that accesses a memory, with an `UNROLL` and no factor, is unrolled whole where it fits (part of #2247)**: up to 256 copies,
  the device's multiplier blocks and half its LUTs, when it takes fewer cycles than pipelined. It was made an access a state, slower
  than with no `UNROLL`.
- **One that is not unrolled is made as with no `UNROLL` (part of #2247)**, pipelined automatically; its warning gives the reason, with the
  LUTs, the multiplier blocks or the cycles, and so does the loop's line in the report.
