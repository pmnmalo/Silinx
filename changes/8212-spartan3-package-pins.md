In short:

- **A bare Spartan-3, -3E, -3A or -3A DSP chip:** an FPGA example made on any of their 70 packages with no board gets
  every port of its bench wired to the chip. Its inputs go on input-only pins first and its clock on a global clock pin.
- **An FG320 drawn right:** its four missing balls are its centre's (J9 to K10), not its corners. An FG456 is drawn
  with its empty ring.

In detail:

- **Every Spartan-3 family package's pins known (part of #8212):** Silinx knew the pins of the four packages of its
  device descriptions and of those its boards wire, none of the 59 others (the XC3S250E PQ208, the XC3S400 FG456…).
  `scripts/gen-package-io-xc7.mjs` now reads Xilinx's Spartan-3, -3E, -3A and -3A DSP pinout tables. They come from
  the Web Archive's copies of Xilinx's zips, which xilinx.com no longer serves, each checked by its SHA-256. The script
  writes `core/package-io-s3.js`: each package's user I/O pins, its input-only pins and its global clock pins (GCLK).
  Each package's I/O and input-only pins together match its datasheet's count. A -3AN takes its -3A's pins, a
  Spartan-3L its Spartan-3's, the XC3S500E VQ100 the XC3S250E's. The lists equal the shipped device descriptions'
  (the Basys2's and Nexys2's packages), and every board's pins are among them. New Project's default pins
  (`core/package-pins.js`) put a clock on the first GCLK P pin.
- **The FG320's and FG456's balls (#8212):** the generator adds them to `core/package-balls.js`. A grid by count
  took an FG320's four missing balls for its corners.
- **Tests:** a package Silinx knows not is now the XC4VLX15 FF676, of which Xilinx publishes no package file (the
  XC3S250E PQ208 was before). `packagePins` takes a board list, to keep a board-only package tested now that every
  board's device has a package file.
  - package-pins: every package's counts, the descriptions' and boards' pins, the -3AN's, the table reader;
  - examples-bare-chips: every example on a bare XC3S250E PQ208 and XC3S400 FG456, and on the FF676 unknown;
  - circuit-chip: the FG320's centre;
  - chip-bench, mcp-device-change, ui/chip-bench: the PQ208's pins chosen, the FF676 unknown;
  - check-pins: the new pinned source.
- The Elbert V2's header P5 has two input-only pins its board calls bidirectional: #8216.
