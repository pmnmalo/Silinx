In short:

- A block RAM on the falling edge of its clock is faster on the Spartan-3E: the block inverts its clock, with no LUT.

In detail:

- **A block RAM's clock inverted by the block (#9904):** on the Spartan-3E, the inverter Yosys makes of a block RAM's clock on
  the falling edge is its CLKAINV / CLKBINV (lowerControlInverters, nextpnr-xdl.js, the slice estimate with them), not a LUT
  and a clock on general routing: a 512x16 one needs 11.4 ns instead of 17.5.
- **Each port of a block RAM timed by its own clock (#9904):** the static timing took one clock and one edge for both ports,
  so the paths of a port on another clock, or on the other edge, were judged against the wrong one, on the Spartan-3E and the
  Spartan-6 (in a RAMB8BWER's simple dual port, the data in on port A's, the data out on port B's). Tests: timing-bram-clock.
