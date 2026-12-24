In detail:

- **Cyclone V, the Silinx toolchain: a small array whose start values are all 0 goes into the memory blocks (MLABs) (#10492)**, not into flip-flops: an MLAB starts at 0. One
  that starts otherwise is made of flip-flops, as before, with a warning now that says so and how to avoid it.
