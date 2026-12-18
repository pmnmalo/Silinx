In short:

- **Check Syntax of a C source:** it now says what Silinx HLS will refuse when it makes the HDL, such as a function the
  file declares but never defines, with the same message the Design pane gives, instead of passing. A test bench's C
  file (the C a SystemVerilog test bench calls through the DPI) is no longer made into HDL, so the simulation no longer
  reports its HLS errors or says it is left out.

In detail:

- **Check Syntax of an FPGA's C, its HDL's errors (#8865):** `core/c-syntax.js` checkCFile, the interface's Check Syntax of
  a file and the MCP's `check_syntax` with `file`: HLS's checks and the RTL blackboxes it calls, then, only when those
  pass, the errors of its HDL's making (core/view-hdl.js viewHdl, as the Design pane's). The simulation's C, a C file
  whose role is Simulation (listed so, else by its path: `sim/`, `tb/`, `test/`, `tb_…`) or one including `svdpi.h`, is
  no HLS source: no HDL made of it (viewHdl's `role`, core/view-hdl.js roleIn), and its Check Syntax, `Analyzing DPI C
  file`, checks it as the DPI's C interpreter does (a program, svdpi.h Silinx's). svdpi.h's text moved to
  core/svdpi-h.js.
