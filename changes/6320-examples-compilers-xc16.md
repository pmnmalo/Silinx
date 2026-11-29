In detail:

- **The PIC24 examples built by XC16 itself in the compilers' test (#6320):** since #5932 Compile Firmware assembles
  a PIC24 node's assembly with silinx-pic24's assembler, so test/examples-compilers.test.js, which checks XC16's
  own output against the examples (#6019), no longer ran XC16 and missed its warnings. The XC16 part of
  `compilePic24` is `xc16Build` (server/xc16-compile.js, moved as it is), which the test calls: each example's
  assembly built by XC16 with its exact warnings, the build said to be XC16's, its .hex run as the example's own.
