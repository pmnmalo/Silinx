In short:

- **Try it an MSP430's C function or assembly routine:** the editor of an MSP430 LaunchPad's `.c` calls one of its
  functions with the arguments typed, and of its `.s` one of its routines with its input registers, built by
  msp430-elf-gcc in the browser, and shows what it returned or changed (registers, flags, globals, memory, pins) and its
  cycles.

In detail:

- **Try it an MSP430's C function or assembly routine (#7082, #6576 for the MSP430 LaunchPads):** a function of an MSP430
  node's `.c` called by a caller generated in place of its `main()` (core/try-c-msp430.js), its program built by TI's
  msp430-elf-gcc in WebAssembly (the page's worker, which now passes the compiler's extra flags; the MCP's in Node,
  server/msp430-try.js, no trust asked), run on the emulated MSP430 to its return: its result, the globals it changed,
  the pins, its cycles, the compiler's warnings by the project's file and line. A routine of its `.s` (core/try-asm-msp430.js,
  through core/try-routine.js): its routines its code's labels, its input registers R4..R15, the node's program built as
  its Build builds it, run from its reset to its `main`, then the routine called until its RET: its registers, SR's
  flags, the RAM it changed by its labels, the pins, its cycles. The node's Try it is its `main.c`, else its first `.c`,
  else its assembly (core/node-try.js). The MCP's `try_routine` with an MSP430's `.c`, `.s` or node. Portuguese. Tests:
  try-asm-msp430 (unit and MCP), try-c-msp430, try-routine, UI try-msp430.
