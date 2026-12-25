In short:

- Spartan-3E: a carry chain left by a SLICEL's XB or YB is timed with ISE's delays; a minimum period may change.

In detail:

- **A SLICEL's carry out on XB and YB (#10388):** it had the SLICEM's delays, for want of a measurement. From ISE's reports: CIN to YB
  0.542 ns (0.465 before, 0.077 short), CIN to XB 0.404 (0.495), a LUT input to XB 1.176 (1.344), one that is also the carry's data input
  0.967 (1.135). BX to XB stays the SLICEM's, an estimate. lock-fpga on LVCMOS33: 9.713 ns, 9.748 before, ISE 9.724, both now by the same
  slice's YB. Of the eleven examples with a clock on the four boards, 3 of 44 change: blinky 6.535 to 6.444 and vga 8.608 to 8.518 on the
  Basys2-100, lock 11.625 to 11.662 on the Basys2-250. nextpnr's own delays are as before. Tests: fpga-slice-delays, synth-carry-delay.
