# C and C++ to hardware (Silinx HLS)

[User's guide](README.md)

High-level synthesis makes a C function into a VHDL or Verilog module, as AMD's **Vitis HLS** does. In a course it
shows the same algorithm twice: as a program, run step by step, and as hardware, with its clock cycles, its registers
and its state machine. Silinx HLS runs in the browser, with nothing to install, and takes a subset of what Vitis HLS
accepts: a source Silinx takes goes through Vitis HLS too, with the same ports. This page is the short guide; the
whole reference is [Silinx HLS: C and C++ to HDL](c-to-hdl.md).

![The isqrt-fpga example: its C, the C Synthesis Report beside it](../../images/hls-report.webp)

## A C function in a project

*Project ▸ Add Source…* (or *[Add]* on the device's row of the Design pane) adds a **C Function (HLS)** (a `.c` file,
C99) or a **C++ Function (HLS)** (a `.cpp` file). The C file is the module's base, as a drawing is: its HDL is
generated from it, read-only, in the project's preferred language, and other modules instance it as any other.

- **The top function** is the module: the one `#pragma HLS TOP name=…` names, else the file's last function that is
  not `main`. The functions it calls are inlined into it.
- **Its ports come from its parameters**: a scalar is an input; a pointer written is an output with a valid signal
  (`p`, `p_ap_vld`); the returned value is `ap_return`; an array is a memory's port (`a_address0`, `a_q0`…); a
  `hls::stream` is a FIFO's. A sequential module also has `ap_clk`, `ap_rst` and the block protocol: `ap_start`
  starts a call, `ap_done` says the results are valid, `ap_idle` and `ap_ready`. Every case: [the module
  made](c-to-hdl.md#the-module-made).
- **Bit widths**: `ap_int<W>` and `ap_uint<W>` (`#include "ap_int.h"`) give a variable exactly the bits it needs.
- **`main()` is the test bench**: it calls the top function and checks the results; it is never synthesized.

**Pragmas** (`#pragma HLS …`, as Vitis HLS's) say how to build it without changing what it computes: `PIPELINE` (a
loop's iterations overlapped, a new one every II cycles), `UNROLL` (a loop's iterations side by side),
`ARRAY_PARTITION` (an array as registers or several memories), `INTERFACE` (a port's protocol), `LOOP_TRIPCOUNT` (the
bound of a loop whose count depends on the inputs), `DATAFLOW`, `INLINE` and more. An innermost loop is pipelined
automatically, as Vitis HLS does. The list: [Pragmas](c-to-hdl.md#pragmas-pragma-hls-).

## Simulate, co-simulate, read the report

A C module's processes (the C editor's buttons, its **C Synthesis (HLS)** processes):

- **C Simulation**: `main()` run by Silinx's C interpreter, its `printf` in the console. The algorithm checked as a
  program, in a moment.
- **C/RTL Co-simulation**: the test bench's calls of the top function replayed on the generated HDL, VHDL or
  Verilog, and their results compared with the C's: PASS or FAIL with each mismatch, and the latency in clock cycles
  (the least, the most and the average).
- **View C Synthesis Report**: what the function is made into: combinational or sequential, the target clock (the
  board's oscillator; with no board on the bench, "the default", 20 ns), the ports, the states and registers, the memories, the multipliers, and each loop's
  iterations, II and cycles, with the warnings (an II asked that cannot be met, and why).
- **View Generated HDL**, and for a sequential module **View State Machine (ASM)**: its machine drawn as an ASM chart.

## The isqrt-fpga example

**isqrt-fpga** (`examples/isqrt-fpga`) is the integer square root of an 8-bit number, on the Basys2 or the Nexys2: the switches
give `n`, the display shows the root and the remainder (`n = root * root + remainder`; 200 shows 14.04).

1. *New Project…* from the **isqrt-fpga** example. Its `src/isqrt.c` holds `isqrt`, the top function: it adds up the odd
   numbers 1, 3, 5… (their sums are the squares) while they fit in `n`; `#pragma HLS LOOP_TRIPCOUNT max=15` bounds the
   loop for the report.
2. **C Simulation** runs `main()`: every `n` from 0 to 255 checked, then `PASS`.
3. **View C Synthesis Report**: a sequential module, `ap_ctrl_hs`, its ports `n`, `remainder`, `remainder_ap_vld`
   and `ap_return`, its loop of up to 15 iterations at II=1, pipelined automatically.
4. **C/RTL Co-simulation**: the same 256 calls on the HDL. How many cycles a call takes depends on `n`: the loop is a
   state machine that runs until its condition is false.
5. `src/isqrt_top.vhd` instances `isqrt` as any other module, calls it again and again on the switches, and keeps
   its results when `ap_done` says they are valid. Simulate its test bench, run it on its board with [Try it](emulator.md), or build it and program the board.
6. `sim/tb_isqrt_random.vhd` tests the hardware of `isqrt` alone at random: 64 values of `n` drawn from seed 1 (0 and 255
   among them), each a transaction through its handshake, checked against `isqrt.c` itself as the reference model. The
   [Test Bench Wizard](verifying.md#constrained-random-stimulus) made it (its *Handshake*, *Constrained random* and
   *Fill Expected from Reference Model*). Select it in the Simulation view and simulate it: `TEST PASSED: 64 vector(s)
   (seed 1)`; with coverage, its three ranges of `n` counted.

## What can be synthesized

The whole function in the top and the functions it calls; fixed sizes (no `malloc`, no recursion); no system calls
(`printf` is ignored, file I/O refused); pointers only to an argument, an array or a variable, no function pointers.
A loop whose count depends on the inputs is a state machine whose latency is unknown (a warning). Each refused
construct has its own message, at its line, saying what to write instead: [the rules](c-to-hdl.md#what-can-be-synthesized-ug1399s-rules).
C++ adds references, templates, classes and `hls::stream`: [C++](c-to-hdl.md#c-cpp-sources).

## The other way: HDL to C

Any module of the project (VHDL, Verilog, or a drawing's HDL) has a **C model**: *View C Model* writes C that
computes what Silinx's simulator computes, `top_init`, `top_eval` and `top_step` (a clock edge), for a C test bench
or a program that runs the design. See [HDL to C](c-to-hdl.md#hdl-to-c-the-other-way).

## For an AI assistant

The MCP server's `hls` tool (the `verify` set) does the same on a C or C++ source: its actions `simulation`,
`cosimulation`, `synthesis_report` and `generated` (the HDL, or a sequential module's ASM chart). See
[Silinx for an AI assistant](ai-mcp.md).

Next: [Simulating](simulating.md). In detail: [Silinx HLS](c-to-hdl.md).
