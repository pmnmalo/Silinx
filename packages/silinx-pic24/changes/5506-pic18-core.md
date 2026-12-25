In short:

- **The PIC18's core:** `silinx-pic24/pic18` runs a PIC18F452's instructions from its `.hex`.

In detail:

- **The PIC18F452's core (#5506):** an entry of its own, `silinx-pic24/pic18` (`Pic18Cpu`, `parseHex`, `writeHex`,
  `readConfig`), written from the PIC18FXX2's data sheet (DS39564C): the 75 instructions with their flags and cycles, the
  multiplier, the banks and the access bank, the FSRs' five ways in, the 31-level stack and the fast one, the table reads and
  the table writes' holding registers, the interrupts' two priorities and latency, Sleep, the resets, the special function
  registers' reset values and read-only bits, the configuration registers. No peripherals yet. Checked against the data
  sheet only, not yet against MPLAB X's simulator.
