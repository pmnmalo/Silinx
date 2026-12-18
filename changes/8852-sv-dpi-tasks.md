In short:

- SystemVerilog's DPI: imported tasks, `output` and `inout` arguments, and C that calls the test bench's functions
  (`export "DPI-C"`).

In detail:

- **The DPI's tasks, outputs and exports (#8852 part 2, phase 7 of #8664):** `import "DPI-C" task` declares a task whose
  call runs the C function; an `output` or `inout` argument (an integral value or a real) is the C's pointer (`int *q`),
  its value after the call the argument's; `export "DPI-C" [c_name =] function f;` lets the C call the test bench's
  function `f` (declared in the C, not defined), run at once in the call's time. Their errors: an `output` string, an
  exported task, an export of no function, of a task or of a function with an `output` argument, an output whose C
  argument is no pointer. A C file calling an exported function is no HLS source: the simulation says it is left out
  (#8865). Tests: lang-verilog-sv-dpi, mcp-sv-interfaces, the UI's systemverilog-dpi.
