In short:

- **HDL breakpoints, through the MCP first:** a test bench's simulation stops at breakpoints on VHDL and Verilog lines,
  with the process, the time and delta, its variables and its calls; then Step Into, Step Over, Step Out, Continue and
  Run to Cursor. The editor's margin and SSim's buttons follow in the next part.

In detail:

- **HDL breakpoints in Simulate, the engine and the MCP (#6650, #6541's phase 2):** the simulator stops before a
  statement of a process, an always block, a task or a procedure (packages/silinx-hdl/src/sim-debug.js), in the middle
  of its delta, and goes on from it when resumed: a run with stops is the same as one with none (blinky-fpga's test
  bench, VHDL and Verilog, compared wave by wave). A breakpoint on a line with no statement stops at the next line's; one
  with none after it, or in a file not simulated, is warned and left out; a function's statements are not stops (it
  runs inside its expression). The breakpoints are the project's Simulation Properties', as the processors' are
  (silinx.json's `system.simulate.breakpoints`): `set_process_properties` `simulation: { breakpoints }` now sets them on
  any project. The MCP's `simulate` stops a test bench at them, `pause` stops it at the statement run after its time,
  `debug` steps it (into, over, out, continue, cursor:N, cursor:FILE:N), each stop said as
  `tb_top.uut.u_pre/always_19 stopped at src/counter.v:25 (breakpoint), at 130 ns, delta 1` with its variables and its
  calls, and in its data (`stopped`, `stops`). Tests: sim-debug, mcp-hdl-debug.
