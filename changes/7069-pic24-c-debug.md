In short:

- **A PIC24's C in Simulate:** breakpoints on the lines of its `.c`, the steps, the call stack by its functions, and its
  global variables in the memory and in the waves, once its Build by XC16 has run.

In detail:

- **Simulate a PIC24's C program: its globals in the waves and its C lines' breakpoints, from XC16's ELF (#7069, a
  follow-up of #6549):** XC16 compiles with -g (its .hex the same) and its Build keeps its ELF
  (build/nodes/<id>/firmware.elf.b64); a Simulate run reads it when it is the firmware's (core/pic24-c-debug.js: its
  .text's words the .hex's; its debug sections unpadded, XC16 writing a zero after each byte; its DWARF 2 lines by their
  PCs; its globals in the data memory, its functions), so a PIC24 node with C has its variables, its breakpoints and its
  call stack as an assembly program has (core/program-vars.js programDebug). The editor's breakpoint gutter is on a
  PIC24's .c. The MCP: run_process firmware keeps the ELF, simulate stops at a C line. Docs (Systems).
