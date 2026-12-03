In detail:

- **Simulate an STM32: its variables, registers, breakpoints and stepping (#7068, a follow-up of #6549):** its ELF's
  debug information (core/stm32-debug.js: its DWARF line table, its routines, its globals in the SRAM); DWARF 5's line
  tables read (core/elf-dwarf.js: clang's, its directories and files by their entries' forms); the STM32 adapter
  (core/system-sim-stm32.js) records its globals' changes and its registers' (R0..R12, SP, LR, xPSR), stops at a
  breakpoint on a C line, steps (Into, Over, Out, Run to Cursor, Pause) with an ARM call stack (BL's LR, an exception's
  return), and shows its SRAM's rows; a System run's inputs give an STM32 node its variables and breakpoints
  (systemInputs). The node in a System document, its Simulate view and the MCP's simulate come with #6647's boards.
