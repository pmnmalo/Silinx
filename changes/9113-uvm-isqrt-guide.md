In short:

- The SystemVerilog guide shows a whole UVM test bench of a C function's hardware (isqrt-fpga's): its agent, its
  scoreboard, and how to run it; Run Regression runs a UVM test bench as any other.

In detail:

- **UVM, part 5: a UVM test bench of a C function, and the guide (#9113, #8665):** `docs/user/en/systemverilog.md`
  shows a UVM test bench of isqrt-fpga's C function made into hardware (an interface, a sequence item, a sequence, a
  driver of Silinx HLS's block protocol, a monitor, an agent, a scoreboard checking each answer against the integer
  square root's definition, an environment, a test), how to run it and what the library leaves out. The interface's
  Run Regression now adds Accellera's UVM library when a test bench uses it, as Simulate and the MCP's `regression` do:
  it compiled without it, and a UVM test bench did not run. Tests: uvm-isqrt (the bench on the hardware in VHDL and in
  Verilog, and with a wrong C), mcp-uvm (simulate and regression), the UI's systemverilog-uvm (Run Regression).
