In detail:

- **A Verilog `defparam` reaches the whole design (#11210)**: an instance of another part of it, by its path from the top module (`defparam top.v.P = 5;`) or upwards, and a parameter of its own module (`defparam A = 3;`), which were left as they
  were with a warning. In a generate block, one that names an instance outside the block is ignored, with a warning; a value that depends on itself is an error.
