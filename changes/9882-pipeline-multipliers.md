In short:

- **Silinx HLS keeps a pipelined loop within the board's multipliers.** A small matrix product of `int`s took 12 of a Basys2-100's 4
  multipliers, and could not be built, with no warning; it now takes 3, and a warning says what was made instead.

In detail:

- **A pipelined loop's multiplications and the device's multiplier blocks (#9882):** a loop pipelined automatically around others,
  its multiplications more than the device has blocks for, has the loops in it pipelined instead, a warning at the loop with the
  count; one with its own `#pragma HLS PIPELINE` is kept as asked, with a warning. The function's sub-modules and a region's
  processes count together. The blocks are counted as the synthesis makes them (`core/c-mul-blocks.js`): a `short` widened to an
  `int` is 16 bits, an `int`'s product its low 32, so a design that fits is not made slower. One that did not fit is slower: the
  4 x 4 product of `int`s takes 229 cycles in place of 77, and of the corpus's 73 designs, for a Basys2-100, one changes (the control-driven
  channels with FIFOs, 2883 cycles in place of 516, its 32 blocks more than the board's 4).
