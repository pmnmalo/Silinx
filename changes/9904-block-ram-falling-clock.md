In short:

- On the Spartan-3E a block RAM on the falling edge of its clock is faster: the block inverts its clock, with no LUT.

In detail:

- **A block RAM on the falling edge (#9904):** on the Spartan-3E the block inverts its own clock (a 512x16 one needs 11.4 ns
  instead of 17.5). The timing of a dual-port block RAM, on the Spartans, judges each port by its own clock and its own edge.
