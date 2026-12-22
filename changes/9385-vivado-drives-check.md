In detail:

- **The 7-series' drive strengths checked against Vivado's bitstream (#9385):** `test/vivado/drives.test.js`, first of the
  weekly Vivado tests: a small design on the Basys 3 with outputs at each drive of LVCMOS33 (4, 8, 12, 16 mA) and LVTTL (4, 8,
  12, 16, 24) and with none asked, built by Vivado, its `.bit` read back, each pin's drive feature held to the one nextpnr's
  fork is to write (pmnmalo/nextpnr-spartan#74); a difference is named by its pin, the drive asked and the feature found.
