In detail:

- **Try it a PIC24's C: the real XC16's test on the ISE runner's nightly (#6734, after #6652):** test/try-c-pic24.test.js
  asks for XC16 as the other real compilers' tests do (SILINX_TEST_COMPILERS, test/compilers-lib.mjs: the image in the
  runner's Docker, or the ISE machine's over ssh; asked for, a missing XC16 fails it) and asserts the real -O1 code's
  results, globals, pins and cycles (XC16 2.10), no warning; it is among the nightly's compiler tests
  (.github/workflows/ise.yml, its inputs too).
