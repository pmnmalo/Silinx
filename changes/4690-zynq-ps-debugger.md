In short:

- A Zynq's program simulated as compiled ARM code can be debugged: breakpoints in its C, steps, its call stack, its
  registers and its memory, as an STM32's.

In detail:

- **The debugger of a Zynq's PS program (part of #4690):** with PS program simulated as Compiled ARM code, a Simulate run stops at
  the breakpoints of the `ps/` folder's C and assembly, and steps (Step Into, Over, Out, Run to Cursor, Pause), with its call
  stack, its exceptions' handlers in it, its registers and its globals, in the waves too; the MCP server's `simulate` does the
  same. A stop changes nothing of the run. With the C interpreter the breakpoints are not used, said in a warning.
