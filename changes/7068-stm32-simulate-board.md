In short:

- **An STM32's C in Simulate:** breakpoints on the lines of its `.c`, the steps, its registers, call stack and memory
  when it stops, and its global variables in the waves, once its Build has run.

In detail:

- **Simulate an STM32 board's C program (#7068, a follow-up of #6549):** a Nucleo-F401RE's or a Blue Pill's node runs the `.hex` its
  Build makes, whose ELF its Build keeps; a Simulate run reads that ELF when its loaded bytes are the `.hex`'s
  (core/program-vars.js programDebug, core/stm32-debug.js stm32HexDebug): its globals in the waves, its C lines'
  breakpoints, its call stack by its functions. The editor of an STM32 node's `.c` has the breakpoint gutter
  (web/js/c-source.js). The MCP's `simulate` stops at the lines and steps (`debug`), its globals and registers in the
  VCD. Tests: c-debug-stm32 (unit and MCP), UI stm32-debugger.
