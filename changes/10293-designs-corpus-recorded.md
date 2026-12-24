In detail:

- **The designs corpus recorded again after the resynthesis through the MUXF5s (#10293):** spi-fpga-slave 24 -> 27 LUTs, 15 -> 14
  slices, and itc99-b05 411 -> 435 LUTs, 212 -> 223 slices (most of its LUTs more are the packer's copies). With and without the
  pass, routed with forty seeds each, the mean period is 4.8 % shorter for the first (4.78 -> 4.55 ns) and 4.0 % for the second
  (11.50 -> 11.04 ns).
- **The corpus's expected warnings no longer name lines of the generated Verilog (#10293):** neorv32's had moved by 72 lines
  since a slice given to a function keeps its own bounds (#9733), a copy of the function for each: the warnings were the same.
