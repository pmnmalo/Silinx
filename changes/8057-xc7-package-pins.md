In short:

- **A bare 7-series or Zynq chip:** an FPGA example made on any Artix-7, Spartan-7, Kintex-7 or Zynq package with no
  board gets every port of its bench wired to the chip, its clock on a clock-capable pin. The chip is drawn with its
  package's own balls (the XC7A35T CPG236 as its 19 by 19 grid, with the Basys 3's clock ball W5).

In detail:

- **Every 7-series and Zynq-7000 package's pins known (part of #8057; fixes #8077 and #8123):** Silinx read the pins of
  these packages only from the boards that wire them (98 of the CPG236's 106 user I/O, none of 43 other packages). It
  now knows every one of the 49 packages from Xilinx's public package files. `scripts/gen-package-io-xc7.mjs` checks
  each file by its SHA-256 and writes `core/package-io-xc7.js`: each package's user I/O pins (its HR and HP banks', not
  a Zynq's processor pins) and its clock-capable pins (MRCC, then SRCC). Each package's count matches its datasheet's,
  and the pins match Project X-Ray's for the packages of the bit database. New Project's default pins on a bare chip
  (`core/package-pins.js`) use them: the clock goes on a board's oscillator pin, else on the first MRCC P pin.
- **A 7-series chip drawn with its own balls (#8123, #8077):** the chip part drew a BGA by its ball count, so the
  CPG236 was a 16 by 16 grid, rows A–R, without the Basys 3's clock ball W5, and an example's clock stayed unwired.
  `core/package-balls.js`, written by the same generator, gives each 7-series and Zynq package its grid, its rows and
  its places with no ball (`core/circuit-parts.js` chipPart). The CPG236 is now 19 by 19, rows A–W, with its 238 balls;
  a CLG485 is drawn with its 484.
- **Tests:**
  - examples-bare-chips: every example on a bare XC7A35T CPG236, XC7S6 CPGA196 and XC7Z010 CLG225, every part wired
    and Check Bench clean;
  - package-pins: every package's counts, the bit database's pins, the clocks;
  - circuit-chip: the CPG236's balls and the generator's reader;
  - chip-bench: blinky's clock on W5 (#8077);
  - check-pins: the new pinned source.
