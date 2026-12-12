In short:

- **A bare GateMate chip:** an FPGA example made on a CCGM1A1 or CCGM1A2 FBGA324 with no board gets every port of its
  bench wired to the chip, its clock on the CLK0 pin. The chip is drawn with each I/O ball named as the GateMate's tools
  and constraints name it (IO_SB_A8), where the package has it.

In detail:

- **The GateMate's package pins known, its chip drawn by its pins' names (#8124, part of #8057):** Silinx knew only the
  43 pins the GateMate FPGA Evaluation Board wires, named by function (IO_SB_A8). The chip part drew the FBGA324's
  balls by their grid names (A1…), so on a bare chip no default pin was chosen and no part was wired.
  `scripts/gen-package-io-gatemate.mjs` reads Cologne Chip's public pin lists (the datasheet's attachment, each file
  checked by its SHA-256, a reported pinned source) and writes `core/package-io-gatemate.js`:
  - each package's 162 user I/O by their function names, the datasheet's count (bank WA's configuration pins, SPI and
    JTAG, an I/O once configured, listed last so default pins take another bank's first);
  - its clock inputs' pins, CLK0…CLK3;
  - its balls, each I/O ball named by its function: `core/circuit-parts.js` chipPart draws IO_SB_A8 at N14.
  New Project's default pins (`core/package-pins.js`) and the bench's wiring use them.
- **Tests:**
  - examples-bare-chips: every example on a bare CCGM1A1, every part wired and Check Bench clean;
  - package-pins: the counts, the evaluation board's pins among them, the clock, the reader;
  - circuit-chip: the drawing;
  - chip-bench: blinky wired, its clock on IO_SB_A8;
  - check-pins: the new pinned source.
