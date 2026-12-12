In short:

- **A bare Virtex chip:** an FPGA example made on a Virtex-4, Virtex-5 or Virtex-6 package with no board gets every port
  of its bench wired to the chip, its clock on a global clock pin. A package whose balls are not a full grid (an SF363,
  its centre empty) is drawn with its own balls.

In detail:

- **Every Virtex-4, -5 and -6 package's pins known (part of #8212):** Silinx knew none of these packages' pins, so a bare
  chip got no default pins. It now knows 20 of the 21 packages from Xilinx's public package files (the XC4VLX15 FF676
  has none). `scripts/gen-package-io-xc7.mjs` now reads them too, each file checked by its SHA-256, and writes
  `core/package-io-virtex.js`: each package's user I/O pins (its IO_ pins) and its global clock pins (GC). Each count
  matches the datasheet's. New Project's default pins (`core/package-pins.js`) put a clock on the first GC P pin.
- **A Virtex chip drawn with its own balls (#8212):** the generator adds to `core/package-balls.js` the 14 Virtex
  packages a grid by count draws wrong: the SF363's empty centre, the FF668's and FF665's missing balls, the FF323's
  324 balls (its V18 I/O ball was missing).
- **Tests:**
  - examples-bare-chips: every example on a bare XC4VLX25 SF363;
  - package-pins: every Virtex package's counts and clocks, its default pins;
  - circuit-chip: the SF363's and FF323's balls and the generator's Virtex reader;
  - check-pins: the new pinned source.
