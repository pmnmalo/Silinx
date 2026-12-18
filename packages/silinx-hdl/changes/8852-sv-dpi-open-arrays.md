In short:

- SystemVerilog's DPI: open arrays (`int a[]`, read in C through `svOpenArrayHandle`) and 4-state wide vectors
  (`svLogicVecVal`); a C file including `svdpi.h` is no longer taken for an HLS source.

In detail:

- **The DPI's open arrays and 4-state vectors (#8852 part 3b, phase 7 of #8664):** an open array argument (`int a[]`,
  `inout real r[]`: a dynamic array, a queue or a fixed-size array) is an `svOpenArrayHandle`, read by `svDimensions`,
  `svSize`, `svLow`, `svHigh`, `svLeft`, `svRight`, `svIncrement`, `svGetArrElemPtr1` and `svGetArrayPtr` (a `void *`,
  #8866's), its elements written back when it is `inout`; a vector over 64 bits may be taken as `svLogicVecVal *`
  (`aval`, `bval`), its x and z kept both ways; Silinx's `svdpi.h` gives them. An open array's function given another
  handle is an error at its C line. A C file including `svdpi.h` is the DPI's, no HLS source: no HDL made of it, no
  errors or "left out" warning in a simulation (#8865's case). Tests: lang-verilog-sv-dpi, c-hdl, mcp-sv-interfaces,
  the UI's systemverilog-dpi.
