In short:

- A new example, isqrt-sim, the first simulation-only one: isqrt's C function with two SystemVerilog test benches, one
  class-based with a covergroup, one UVM. New Project offers it under Circuit (no device) and opens it on its test bench.

In detail:

- **The simulation-only examples, and isqrt-sim (#9116):** a new kind of example, named with the suffix `-sim`
  (`core/examples.js` SIM_ORDER): no device on its bench, its modules and test benches the bench's own, simulated and
  never built. New Project offers it under Circuit, after the Circuit examples, and opens it on its test bench; the
  MCP's `list_examples` lists it among a circuit's examples (`simulation: true`), `new_project_from_example` makes it
  with no device, and another start is refused. Its first, **isqrt-sim**, holds isqrt-fpga's C function (Silinx HLS)
  and two test benches: `sim/tb_isqrt_cov.sv`, a class for one call with its argument random under a `dist`
  constraint and a covergroup on the argument's ranges and the 16 roots, called until every bin is hit, each answer
  checked; and `sim/tb_isqrt_uvm.sv`, the UVM test bench of #9113 (its test fixture now the example's file). Its
  verification plan holds both, and Run Regression and the MCP's `regression` run them. isqrt-fpga and the test designs
  are unchanged. Tests: isqrt-sim-example (the kind's rules, the class-based bench on the hardware in VHDL and in
  Verilog, and with a wrong C), mcp-sim-example (list_examples, new_project_from_example, simulate, regression),
  uvm-isqrt and mcp-uvm (the example's bench), the UI's project-start-step (New Project ▸ Circuit ▸ isqrt-sim,
  simulated).
