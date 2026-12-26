In short:

- **Silinx HLS: a pipelined loop unrolled by a factor uses both ports of its memories**: 32 elements copied with `UNROLL
  factor=2` take 19 cycles, not 35. AMD's DATAFLOW example `autorestart` takes 172 cycles, not 322.

In detail:

- **Unrolled loops (#2247)**: the copies' accesses are shared between a two-port memory's ports when the II is lower so, where they
  all took the first. The writes of different elements by two iterations, `c[i]` and `c[i + 1]` of a loop stepped by two, no longer
  hold the II. A loop whose count is a constant multiple of the factor has no exit between its copies: fewer LUTs, and shorter
  paths. Constants added one after another (`i + 1 + 1`) are one adder.
- **What it takes (#2247)**: at a lower II an unrolled loop's multiplications share fewer multiplier blocks (`c[i] = a[i] * k` by two: 6
  DSPs, not 3), and a memory used on both ports may be made of block RAM instead of distributed RAM.
- On a device with too few multiplier blocks for that, the loop is made on one port as before, with a warning (#9882).
- **A template function's loop** has its own count in the report for each of its values (#10952): `g<8>` and `g<11>` both said 8.
- The warning of an II over the one asked says `two ports` when both are taken, and names the dependence when it is what holds
  the II.
