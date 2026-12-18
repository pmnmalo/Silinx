In short:

- SystemVerilog test benches can call the project's C functions (`import "DPI-C"`), run on Silinx's C interpreter in the browser.

In detail:

- **SystemVerilog's DPI (#8852 part 1, phase 7 of #8664):** `import "DPI-C" [pure|context] [c_name =] function …` calls a C function of the project's `.c` files on Silinx's C interpreter, with integral (64 bits or fewer), real and string arguments and results; the C's globals kept for the run and its `printf` in the console; in the interface's Simulate Behavioral Model, the MCP's `simulate` and regressions. Imported tasks, output arguments and `export "DPI-C"` are not supported yet; SystemC's DPI, `import "DPI-SC"`, is refused with a message that names `"DPI-C"`.
