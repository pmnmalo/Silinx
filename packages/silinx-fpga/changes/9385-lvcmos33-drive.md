In short:

- **7-series, LVCMOS33 at 12 mA, the default, and at 16 have their own bits**, no longer those of 8 and 12 mA: the bitstream of every
  design with such an output changes.

In detail:

- **7-series, the drive strengths (#9385):** nextpnr-himbaechel-xc7 0.8.0 (pmnmalo/nextpnr-spartan#74). `nextpnrXdc` no longer warns of
  LVCMOS33 at 12 and 16 mA, and writes 24 mA on LVTTL and LVCMOS18 and 12 on LVCMOS12.
