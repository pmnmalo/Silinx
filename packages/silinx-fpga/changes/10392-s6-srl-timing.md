In short:

- **Spartan-6:** the minimum period of a design with shift registers (delay lines) was reported too short, up to half of ISE's: a
  constraint could be said met when it was not. In the releases up to 16.0.3 too: check such a design's timing again.

In detail:

- **A shift register timed with its own delays on the Spartan-6 (#10392).** Its output came 0.46 ns after the clock (0.54 at speed grade
  -2), a second flip-flop's delay; it is 1.06 to 1.16 ns (1.46 to 1.55), by its place in the slice. Its cascade output (Q31), its data
  through the slice's bypass, its address and its write enable were in no path. Two cascaded SRLC32E on the same routing: 1.96 ns
  reported before, 3.30 now, 3.25 by ISE. The delays are ISE's, on seven designs; three designs of shift registers kept out of the
  fit have the same delays, and periods 1.4 to 2.9 % above ISE's.
- **A LUT RAM's delays (#10392)** after a write, through its F7 and F8 and for the data before the clock, by the way it comes in, are
  ISE's in place of a LUT's and a flip-flop's. Two LUT RAM designs measured were both in the fit; a third, kept out, has periods 1.7
  and 0.6 % above ISE's at the two speed grades. Five data setups were measured at one speed grade only, the other's scaled from it.
  The write address keeps the setup it had, a LUT's, never shorter than ISE's: its own, by pin, are #10450's.
- **A second flip-flop's output** through the slice's multiplexer has its own delay, 0.46 ns, not the first's 0.41.
- nextpnr's routing step is given the shift registers' and the second flip-flops' delays, so the examples that have them route
  otherwise: over 24 examples and boards, three placements each, 22 periods are longer, 22 shorter and 28 the same (0.9 % longer on
  average, within chance). micro80-fpga's best of three is longer on its four boards (9.42 ns on the Atlys, 9.90 on the Nexys3, 10.93
  on the Mimas V2, 11.52 on the EDGE Spartan 6; 8.68, 9.49, 10.72 and 11.06 before).
  Tests: s6-srl-timing, s6-inverted-clocks; examples-nextpnr-s6-pack and s6-nextpnr-parity (an example's best of three seeds beyond
  the limit is judged on nine seeds).
