In short:

- The EDGE Spartan 6 (XC6SLX9-2 in TQG144) is built by the Silinx toolchain: synthesis, Map, Place & Route, timing and
  the bitstream, in the local server and in the browser edition, with no Xilinx tool.

In detail:

- **The EDGE Spartan 6 in the Silinx toolchain (#7364's phase 3):** the XC6SLX9 in TQG144 is one of the Spartan-6 parts
  the Silinx toolchain takes (`s6OpenStatus`, the browser's devices), with its own device description and pads (#7378)
  and nextpnr's chip database (#7421), the Mimas V2's die's bit databases and -2 timing model. Every example builds on it
  with no warning, and its bitstream is byte-identical with ISE's for the same routing, with a clean DRC. The board
  joins the examples' tests, the nextpnr update's comparison and the nightly ISE tests; its MCP test
  (`test/mcp-edge-spartan6.test.js`) and its UI test (Toolchain Settings, Generate Programming File) are new.
