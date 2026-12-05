In short:

- The Numato Mimas V2 (XC6SLX9-2) is built by the Silinx toolchain: synthesis, Map, Place & Route, timing and the
  bitstream, in the local server and in the browser edition, with no Xilinx tool.

In detail:

- **The Mimas V2 in the Silinx toolchain (#7337, #7066's phase 5):** the XC6SLX9 in CSG324 is one of the Spartan-6 parts
  the Silinx toolchain takes (`s6OpenStatus`, the browser's devices), with its own device description, bit databases,
  nextpnr chip database and -2 timing model (#7130, #7222, #7281, #7328). Every example builds on it with the board's
  warnings alone (its display's fourth digit, and uart's `rx`, on a header pin), and its bitstream is byte-identical
  with ISE's for the same routing, with a clean DRC. The board joins the examples' tests, the nextpnr update's
  comparison and the nightly ISE tests; its MCP test (`test/mcp-mimas-v2.test.js`) and its UI test (Toolchain
  Settings) are new.
