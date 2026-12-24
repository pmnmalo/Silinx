In short:

- **micro80 on the Tang Nano 20K and the Tang Primer 25K:** the example runs on both boards with the Silinx toolchain; on every
  Gowin a wide single-port block RAM no longer gives hold violations that are not real.
- **Dual-port memories on the Gowin:** the timing of their second address is now checked. A design with a dual-port memory may now
  report a lower clock frequency, or a timing violation that was hidden before: the design has not changed, the report was wrong.

In detail:

- **micro80 back on the Tang Nano 20K and the Tang Primer 25K (Fixes #6847):** nextpnr's chip databases for the Gowin are corrected
  in memory as Silinx runs it (silinx-fpga's `chipdb-timing.js`), without waiting for a YoWASP package with nextpnr's 538fd34; the
  warning of false hold checks, which a wide single-port block RAM could give, is gone with them.
- **The Gowin examples' references without line numbers (#9898, part of #6847):** the routed design's SHA-256 leaves out the lines
  of the Verilog its cells come from, so that a change that only moves them asks for no new reference.
