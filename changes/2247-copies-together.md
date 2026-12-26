In short:

- **Silinx HLS: the copies of a loop unrolled by a factor are made together with `PIPELINE off` too**: AMD's example
  `using_template_function` takes 19 cycles, not 54.

In detail:

- **Unrolled loops not pipelined (#2247)**: their copies took their states one after another, the memories' second port idle. An
  iteration's copies are now scheduled together, and the next iteration starts once it has ended: 32 elements with `factor=4` take 26
  cycles. For a count that is a multiple of the factor and a body with no branch. It takes more LUTs and multipliers
  (`using_template_function` 2065 LUTs on the Artix-7, not 1482); where the device has too few multiplier blocks, the copies are made
  one after another, with a warning.
