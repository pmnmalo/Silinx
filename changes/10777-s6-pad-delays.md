In short:

- **Spartan-6:** the setup and clock-to-pad times reported now follow each pin's I/O standard, drive and slew. A slow or weak output was
  counted up to 4 ns too fast, so an OFFSET constraint could be said met when it was not.

In detail:

- **The Spartan-6's pads timed by their I/O standard, drive and slew (#10777)**, as ISE's trce times them, at speed grades -3 and -2: LVCMOS12 to
  LVCMOS33 and LVTTL, 2 to 16 mA, slow, fast and quiet. Every pad had LVCMOS25's delay at 12 mA, slow; another standard still has. The clock's own pad
  counts too: 0.52 ns more for LVCMOS33. On two designs kept out of the measurement, with the wires' correction (#10781), OFFSET OUT's mean error
  against trce goes from -1.89 to -0.02 ns at -2 and from -1.55 to -0.02 at -3, OFFSET IN's from -0.16 to 0.03 and from -0.09 to 0.02.
  Tests: s6-pads-ise.
