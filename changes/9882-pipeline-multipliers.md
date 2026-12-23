In short:

- **Silinx HLS says when a function takes more multipliers than the board has**, and keeps a small one within them where it can: a
  4 x 4 matrix product of `int`s took 12 of a Basys2-100's 4 multipliers, refused only at synthesis; it now takes 3, in 229 cycles
  in place of 77.

In detail:

- **A pipelined loop's multiplications and the device's multiplier blocks (#9882):** a loop pipelined automatically around others,
  over the device's blocks, has the loops in it pipelined instead, a warning at the loop with the count, when that comes within the
  blocks and takes no more registers or LUTs, by the estimates. Otherwise, and with the loop's own `#pragma HLS PIPELINE`, the
  hardware is as before, and a warning gives the blocks the function takes, by an estimate, and the device's. A function's sub-modules and a region's
  processes count together.
- **The blocks are estimated as the Silinx toolchain's synthesis makes them** (`core/c-mul-blocks.js`), for these limits and for the inner
  loops' over partitioned arrays (#2249): a `short` widened to an `int` is 16 bits, an `int`'s product its low 32, and a
  multiplication by few bits (`x * 3`) takes blocks too, so `sin` and `pow` of `double` are over a Basys2-100's.
