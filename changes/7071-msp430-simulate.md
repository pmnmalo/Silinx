In short:

- **An MSP430 LaunchPad's program in Simulate:** breakpoints on the lines of its C or assembly, the steps, its registers,
  call stack and memory when it stops, and its global variables (or its data labels) in the waves, once its Build has run.

In detail:

- **Simulate an MSP430 LaunchPad's program (#7071, a follow-up of #6549):** an MSP-EXP430G2ET's or an MSP-EXP430FR2433's
  node runs the `.hex` its Build makes, whose ELF its Build keeps; a Simulate run reads that ELF when its loaded bytes are
  the `.hex`'s (core/program-vars.js programDebug, core/msp430-debug.js msp430HexDebug; an `.elf` given as the node's
  firmware, msp430NodeDebug): its globals in the waves, its C lines' breakpoints, its call stack by its functions. An
  assembly program's lines come from as's `-g` (@silinx/msp430-gcc's driver) and its labels are its data (in the RAM,
  each up to the next label) and its routines. The call stack counts a CALL of the very next instruction (the start-up
  code's `CALL #main` with an assembly program's `main` right after it) by its opcode. The MCP's `simulate` stops at the
  lines and steps (`debug`), its globals and registers in the VCD. Tests: c-debug-msp430 (unit and MCP), msp430-debug,
  silinx-msp430-gcc-flags, UI msp430-debugger.
