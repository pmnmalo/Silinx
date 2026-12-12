In short:

- **A bare Gowin chip:** an FPGA example made on any Gowin package with no board gets every port of its bench wired to
  the chip, its clock on a global clock pin.

In detail:

- **Every Gowin package's pins known (part of #8057):** Silinx read the Gowin packages' pins only from the boards that
  wire them (the Tang Nano 9K's 42 of the GW1NR-9C QN88's 71). `scripts/gen-package-io-gowin.mjs` reads Apicula's chip
  databases from YoWASP's nextpnr-himbaechel-gowin, already a dependency (no download), and writes
  `core/package-io-gowin.js`:
  - each package's user I/O, the datasheet's count. The GW5A-25A MG121's four balls bonded to two I/Os (a JTAG pin and
    a configuration I/O, A2 and A2_B8A) are kept once, by their own names.
  - its global clocks' true pins (GCLKT).
  New Project's default pins (`core/package-pins.js`) use them: the clock goes on a board's oscillator pin, else on the
  first GCLKT pin.
- **Tests:**
  - examples-bare-chips: every example on a bare GW1NZ-1 QN48 and GW5A-25A MG121, every part wired and Check Bench
    clean;
  - package-pins: the counts, every pin drawn, the boards' pins among them, the clocks, the reader.
