In detail:

- **What the LaunchPads' boards need of the emulator (#6648, phase 4b):** `new Msp430(device, { crystal })`: the G2553's
  LFXT1 with no crystal (the LaunchPad's is not connected) leaves ACLK without a clock (said once), LFXT1OF set and OFIFG
  set again whenever the program clears it; `parseElf` (src/elf.js), a program's bytes from its ELF's sections at their
  load addresses, as objcopy writes them; `cpu.tookInterrupt` (a step that took an interrupt, for a debugger's call
  stack); Msp430Node's pins named P1_0 (a System's pin names have no dot), its `before` and `after` hooks around each
  instruction (a debugger's). Tests: msp430-boards, system-sim-msp430.
