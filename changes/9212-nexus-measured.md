In detail:

- **The Lattice Nexus measured (#9212, phase 0):** `scripts/nexus-measure.mjs` builds each example on a CrossLink-NX
  (LIFCL) or Certus-NX (LFD2NX) part with the open tools, outside the IDE: the Silinx toolchain's flat Verilog (as a
  ULX3S project) through Yosys's `synth_nexus`, nextpnr-nexus and Project Oxide's prjoxide, YoWASP's
  `@yowasp/nextpnr-nexus` 0.11.825 (a development dependency), each bitstream read back by `prjoxide unpack` and packed
  again the same, and prints a table per part. Every example builds on the LIFCL-40-9BG400C, the LIFCL-17-8BG256C and the
  LFD2NX-40-8BG256C with no warning, seeds 1 to 5, the board's 25 MHz met; the oscillator (OSCA) and the block RAM too.
  Each port gets a pin from Project Oxide's database (nextpnr-nexus places none itself), a carry chain's feed-in CIN is
  cut as upstream nextpnr does since August 2026 (Yosys 0.71 ties it to 0, which 0.11.825 refuses), and the clock is
  given as `--freq` (nextpnr-nexus leaves a PDC's clock on the port's net). `test/nexus-measure.test.js` (the script's
  parts; nextpnr-nexus's parts; gates, blinky, OSCA and a block RAM built on the LIFCL-40); the results in
  docs/TOOLCHAIN.md; `@yowasp/nextpnr-nexus` in Dependabot's group of YoWASP's packages; NOTICE. The Nexus is not a
  family of Silinx yet.
