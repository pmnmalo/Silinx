In short:

- Sipeed Tang boards: an LVDS output's bank is configured at the voltage it needs, 2.5 V or 3.3 V, as Gowin's own tools do, not at 1.2 V.

In detail:

- **The voltage of a Gowin bank with LVDS outputs (#11454):** it was written as 1.2 V, as in Apicula 0.32, for a true LVDS pair with no other
  output in its bank and for every `ELVDS_OBUF` and `ELVDS_IOBUF`. It is now that of the bank's other outputs, or else the LVDS standard's. A tristate
  output alone in its bank had the same fault, at any standard. An LVDS output that needs more than its bank's voltage is an error that names
  both. MIPI outputs keep 1.2 V. No real board was tried. Test: gowin-vendor-fuses.
- **An `rPLL` with `ODIV_SEL` 32 on the Gowin (#11461):** the setting Gowin's tools write for that divider alone (`SFTDLY`) is in the `.fs`. Test:
  gowin-vendor-fuses.
- **Two block RAM settings of Gowin's tools (#11463):** the mark of constant byte enables in two-port memories of 16 and 18 bits, and seven
  attributes of the Tang Nano 1K's single-port and simple two-port memories, whose function is not documented, are in the `.fs`. Test:
  gowin-vendor-fuses.
