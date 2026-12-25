In short:

- **Spartan-6:** the path to a LUT RAM's write address is timed as ISE times it, by its pin; it was counted up to 0.6 ns too long.

In detail:

- **A LUT RAM's write address timed by its pin on the Spartan-6 (#10450).** Every pin had a LUT's setup before the clock, 0.29 to 0.34 ns
  at speed grade -3. Each now has its own, from -0.23 ns on D2 to 0.28 on D6, as have the bypasses that carry the address's high
  bits, at speed grades -3 and -2; the data's setups are all measured too, none scaled from the other grade. Two designs kept out of
  the fit, all of whose address pins are used: over 66 setups the shortest is 0.010 ns under ISE's, the address pins' the same as ISE's,
  and the minimum period is 1.2 % above ISE's at -3 and 0.9 % under it at -2. The data of a 32-word RAM through a bypass stays
  up to 0.37 ns long, never short. No example's period changes; nothing in the bitstream does.
  Tests: s6-srl-timing, s6-inverted-clocks.
