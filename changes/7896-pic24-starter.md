In short:

- A new Explorer 16/32 project starts with a starter `main.c` that blinks its LED, built by Silinx's XC16, as the other
  boards' projects start with theirs.

In detail:

- **The PIC24's starter (#7896):** a single device project for the Explorer 16/32 (New Project, the MCP's `new_project`)
  starts with `pic/main.c`, which blinks the LED D3 (RA0) every half second with `<libpic30.h>`'s `__delay_ms` at the
  Fcy the part starts with (2 MHz). Its firmware is `pic/build/pic.hex`, built by Implement's Build or a run's first
  build with Silinx's XC16 (#7813), with no warning. Before this, the project had no program and its console line said
  that its row's Add Source made one. The New Project wizard's summary names the starter as it does for an STM32's or
  an MSP430's. `core/processor-board.js` (`pic24Starter`).
- The specification no longer says that a PIC24's C needs XC16 installed and cannot be built in the browser
  (`docs/SYSTEMS.md`, left behind by #7813).
- Tests:
  - processor-board: the starter and the console's line;
  - mcp-processor: `new_project`;
  - xc16-open: built by Silinx's XC16 with no warning, its `.hex` toggling RA0 every 500 ms on the PIC24 emulator;
  - UI processor-board: New Project's line, in English and Portuguese.
