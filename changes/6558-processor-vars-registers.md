In short:

- **A processor's variables and registers in Simulate:** an assembly program's named data (an Arduino's `.dseg`, a
  PIC24's `.bss`) are waves of their own beside its pins, each change kept; its registers are shown when the run stops.

In detail:

- **Simulate a processor, 2c: its variables in the waves, its registers when the run stops (#6558, #6549, #6541's phase
  2):** the assemblers give their data labels (core/avr-asm.js data; silinx-pic24's assemble and assembleProgram data);
  a Simulate run's processor node, its assembly source assembled again and matched with its firmware
  (core/program-vars.js), records each variable of up to 4 bytes at every change (the AVR's and the PIC24's adapters'
  watchVars, checked after each instruction), a wave of 8, 16 or 32 bits under the node's `vars` scope (core/system-waves.js);
  its registers (an AVR's r0..r31, SREG, SP, PC; a PIC24's W0..W15, SR, PC) in the run's report, shown by the Simulate
  view when the run stops and given by the MCP's simulate (registers). A sketch's or a C program's variables (their
  .elf's symbols) are not yet. Portuguese caption; docs (Systems).
