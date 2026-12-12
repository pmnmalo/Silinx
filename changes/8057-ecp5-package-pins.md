In short:

- **A bare ECP5 chip:** an FPGA example made on any ECP5 package with no board gets every port of its bench wired to
  the chip, its clock on a primary clock pin.

In detail:

- **Every ECP5 package's pins known (part of #8057):** Silinx read the ECP5 packages' pins only from the boards that
  wire them (the ULX3S's 94 of the CABGA381's 197), and knew none of 35 other packages.
  `scripts/gen-package-io-trellis.mjs` reads Project Trellis's databases from YoWASP's nextpnr-ecp5, already a
  dependency (no download), and writes `core/package-io-ecp5.js`:
  - each package's user I/O, the datasheet's count (an LFE5UM's TQFP144 its LFE5U's die's);
  - its primary clocks' true inputs (PCLKT).
  New Project's default pins (`core/package-pins.js`) use them: the clock goes on a board's oscillator pin, else on the
  first PCLKT pin. A package drawn with fewer balls than its own, the CSFBGA285, has only its drawn pins chosen; its
  faithful drawing is #8153.
- **Tests:**
  - examples-bare-chips: every example on a bare LFE5U-25F TQFP144 and LFE5UM-45F CSFBGA285, every part wired and Check
    Bench clean;
  - package-pins: the counts, the boards' pins among them, the clocks, the CSFBGA285's drawn pins, the reader.
