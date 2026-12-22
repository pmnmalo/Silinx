In short:

- **Outputs of the 7-series boards at their full drive:** the Silinx toolchain gave a 3.3 V output (LVCMOS33) the drive of 8 mA
  instead of its 12 mA default. Implement a design again to have it.

In detail:

- **7-series, LVCMOS33 at its own drive (#9385):** nextpnr's fork 0.8.0 (pmnmalo/nextpnr-spartan#74) writes LVCMOS33 at 12 mA, the
  default, and at 16 with their own bits, no longer those of 8 and 12: the bitstream of every 7-series design with such an output
  changes. A port that asks for 12 or 16 mA no longer has a warning, and 24 mA on LVTTL and LVCMOS18 is applied.
