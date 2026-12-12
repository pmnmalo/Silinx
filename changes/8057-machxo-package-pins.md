In short:

- **A bare MachXO2 or MachXO3 chip:** an FPGA example made on a MachXO2 or MachXO3 package with no board gets every port
  of its bench wired to the chip, its clock on a primary clock pin, the configuration's pins last.

In detail:

- **Every MachXO2 and MachXO3 package's pins known (part of #8057):** Silinx read their pins only from the boards that
  wire them (the STEP-MXO2's, the MachXO3 Starter Kit's), and knew none of 14 other packages.
  `scripts/gen-package-io-trellis.mjs` now also reads Project Trellis's databases from YoWASP's nextpnr-machxo2, already
  a dependency (no download), and writes `core/package-io-machxo.js`:
  - each package's user I/O (Trellis lists one pin more than the datasheet's count on each, checked; an LCMXO2-640U's
    TQFP144 its LCMXO2-1200's die's), the pins with a configuration function (JTAG, SPI, PROGRAMN, DONE…) last, so that
    New Project's defaults take the others first;
  - its primary clocks' true inputs (PCLKT).
  The LCMXO3-4300's CABGA400 is not in Trellis: Silinx keeps knowing it by its boards' pins only (none so far).
- **Tests:**
  - examples-bare-chips: every example on a bare LCMXO2-1200HC TQFP100 and LCMXO3LF-6900E CSFBGA256, every part wired
    and Check Bench clean;
  - package-pins: the counts, every pin drawn, the boards' pins among them, the clocks, the configuration's pins last,
    the reader.
