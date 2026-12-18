In short:

- SystemVerilog's DPI: arrays, vectors wider than 64 bits (`svdpi.h`'s `svBitVecVal`) and output strings.

In detail:

- **The DPI's arrays and wide vectors (#8852 part 3a, phase 7 of #8664):** a vector of more than 64 bits goes to C as an
  array of 32-bit words, its least significant first (`const svBitVecVal *`; `#include "svdpi.h"`, IEEE 1800's, which
  Silinx gives when the project has none); a fixed-size unpacked array as a C array, its left element C's `[0]`; an
  `output string` as a `const char **`. A subroutine's argument takes unpacked dimensions (`int a[4]`), the test bench's
  functions too. Open arrays (`svOpenArrayHandle`) and 4-state vectors (`svLogicVecVal`) wait for the C interpreter's
  `void *` results (#8866). Tests: lang-verilog-sv-dpi, mcp-sv-interfaces, the UI's systemverilog-dpi.
