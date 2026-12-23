In short:

- **Silinx HLS: a loop over partitioned arrays runs its inner loop at once, as Vitis HLS does.** A 16 x 16 matrix product with
  `ARRAY_PARTITION` makes an element a cycle: AMD's two examples take 8,050 and 7,838 cycles, from 155,005 and 351,661
  (Vitis HLS: 9,029 and 9,028). Their hardware is larger: 72 multiplier blocks
  each by the report, from 12.

In detail:

- **An inner loop unrolled over a partitioned array's memories (#2249):** in a pipelined loop each access of an array partitioned
  `cyclic`, `block` or `complete` is proved to be in one memory when it is made (`core/c-bank-proof.js`): the inner loop's counter has
  its value in each iteration, and a block's index the range its accesses inside the array say. The loop is then a pipeline of
  stages, each memory's port apart, and the loop pipelined automatically is the one around the inner loop when that gains. One
  access not proved, and the loop is made as before. `DEPENDENCE variable=` of the array frees its memories.
  The hardware grows with the inner loop's iterations, each its own multiplier: the two examples have 72
  multiplier blocks each by the report, from 12, and fewer LUTs by the estimate (2,193 from 3,034, and 3,895 from 4,276). It is made only where the device has room: with more multipliers than the device's, over twice the LUTs, or
  over half the device's LUTs and more than before, by an estimate, the loop is made as before, with a warning that says so. For a Basys2-100, all
  73 designs of the HLS corpus give the same hardware as before. `#pragma HLS PIPELINE off` in the loop around the inner one keeps the smaller on any device.
