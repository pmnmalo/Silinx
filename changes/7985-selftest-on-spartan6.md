In short:
- **selftest-fpga on the Spartan-6's boards:** the board self-test example builds on the Nexys3, the Atlys, the Mimas V2
  and the EDGE Spartan 6 too.

In detail:
- **selftest-fpga on the Spartan-6 (#7985):** nextpnr-himbaechel-spartan6 pinned at 0.7.2, whose packer takes Silinx's
  Map's rule for a carry slice's gates, so the example packs, places and routes on the four Spartan-6 boards; it is back
  in the Spartan-6's examples (test/examples-lib.mjs S6_EXAMPLES, the Atlys's nextpnr pack test), and the user guide's
  examples page says so.
