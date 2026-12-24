In short:

- The debugger of a Zynq's program simulated as compiled ARM code shows the processor's instructions: a step of one at a
  time, and breakpoints on any of them.

In detail:

- **The instructions of a Zynq's PS program (part of #4690):** with PS program simulated as Compiled ARM code, a stopped run shows
  the ARM and Thumb instructions around the one about to run, with their addresses, bytes, routines and source lines. Step
  Instruction runs one; a click left of an instruction sets a breakpoint there, for that run only (the console says so when
  the bench is run again). The MCP server's `simulate` has the same: `debug: ["instruction", "address:0x5c"]`.
