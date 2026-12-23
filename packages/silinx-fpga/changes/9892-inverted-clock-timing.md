In short:

- The Spartan-3E's and Spartan-6's timing no longer says "met" for a clock inverted in a LUT and never timed: it is timed as
  the same clock, half a period later.

In detail:

- **A clock inverted in a LUT is the same clock (#9892):** a RAM written on the falling edge had its clock inverted in a LUT, a
  net the static timing took for an unrelated clock: the paths between the two were not timed, and a 3 ns PERIOD was "met"
  for a design that needs 11.6. fpga/timing-clocks.js follows a clock back through the buffers and the LUTs that pass or
  invert one input (lutThrough, clockTracer, derivedClocks); the paths are timed at the clock's other edge, the way through
  the LUT their clock skew (derivedSkew), in the periods, the hold checks and the pads' delays, on the Spartan-3E and the
  Spartan-6. The timing report says each such clock, its pins and its skew.
- **Clocks not timed against each other are named (#9892):** the timing step says each pair of unrelated clocks with paths
  between them, and that the constraints were met on the paths timed, instead of "All constraints were met." (untimedClocks).
  Tests: timing-inverted-clock.
- **A LUT RAM's and a shift register's clock inverted by its slice (#9892):** on the Spartan-3E, the inverter Yosys makes of a
  RAM's clock on the falling edge (extractinv) is the slice's CLKINV, as a flip-flop's (lowerControlInverters, the slice
  estimate with it), not a LUT and a clock on general routing: the 16x1 RAM's design needs 5.38 ns instead of 11.6, and a
  dual-port one, whose clock could not be routed to the LUT, is implemented. Tests: timing-inverted-clock (routed, simulated
  after Place & Route), nextpnr-engine.
