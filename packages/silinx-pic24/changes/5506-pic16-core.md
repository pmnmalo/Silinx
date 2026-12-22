In short:

- **The mid-range PIC's core:** `silinx-pic24/pic16` runs a PIC16F877A's instructions from its `.hex`, with no peripherals
  yet.

In detail:

- **The PIC16F877A's core (#5506):** an entry of its own, `silinx-pic24/pic16` (`Pic16Cpu`, `parseHex`, `writeHex`,
  `readConfig`), written from the PIC16F87XA's data sheet (DS39582C): the 35 instructions with their flags and cycles, the
  four banks and INDF, PCL and PCLATH, the 8-level circular stack, the interrupts' logic and latency, Sleep, the
  resets, the special function registers' reset values and read-only bits, the configuration word. Checked against the
  data sheet only, not yet against MPLAB X's simulator.
- **The Intel HEX records read in one place (#5506):** `ihex.js`, for both families; the PIC24's `parseHex` as before.
