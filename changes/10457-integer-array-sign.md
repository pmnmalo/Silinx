In short:

- **The Silinx toolchain** built an array of integers with no negative value (`integer range 0 to 255`) wrong: 193 was read as -63. Since version 15.10.1; it is right now.

In detail:

- **An array of integers whose range has no negative value (#10457)**, a signal's or a constant's, was built with signed words, with no message: a value that used
  their top bit was read as a negative one. The simulation was right, and so were variables, records' fields, and single integers. Its words have the sign that the range
  needs now, as a single integer has. A design with such an array, built with version 15.10.1 to 16.0.3 and values in the range's upper half, is worth building again.
