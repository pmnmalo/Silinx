In short:

- **A bare iCE40 chip:** an FPGA example made on an iCE40 package with no board gets every port of its bench wired to the
  chip, its clock on a global buffer's pad.

In detail:

- **Every iCE40 package's pins known (part of #8057):** Silinx read the iCE40 packages' pins only from the boards that
  wire them (the iCEBreaker's 34 of the SG48's 39), and knew none of 31 other packages.
  `scripts/gen-package-io-ice40.mjs` reads nextpnr's iCE40 chip databases from YoWASP's nextpnr-ice40, already a
  dependency (no download), and writes `core/package-io-ice40.js`:
  - each package's user I/O, the datasheet's count (an LP4K's or HX4K's its own packages of the 8K's die);
  - the pads of its global buffers (GBIN), by the buffer's number.
  New Project's default pins (`core/package-pins.js`) use them: the clock goes on a board's oscillator pin, else on the
  first GBIN pad. A package drawn with other pins than its own (the QN84, the CB132, the UWG30) has only its drawn pins
  chosen; its faithful drawing is #8159.
- **Tests:**
  - examples-bare-chips: every example on a bare iCE40HX8K CT256 and iCE40HX1K CB132 (its drawn pins), every part wired and Check Bench
    clean;
  - package-pins: the counts, the boards' pins among them, the GBIN pads, the chipdb reader on a blob of its own;
  - package-pins and chip-bench: their "known by its board only" cases on the Papilio One's VQ100, the iCEBreaker's
    SG48 being known in full now.
