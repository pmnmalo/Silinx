In short:

- **Spartan-6:** the minimum period reported is closer to ISE's: a wire over a column of block RAMs or over the centre of the FPGA was
  counted up to 0.2 ns too short each time, so on the Atlys a period could be 5 to 8 % too short, and a constraint be said met when it was not.

In detail:

- **The Spartan-6's wires timed by the columns they pass over (#10540).** A wire over a column of block RAMs, of DSP48A1s or of the
  clocks is longer than the same wire over slices: 0.06 to 0.13 ns over block RAMs, 0.11 to 0.23 over the clocks and 0.01 to 0.03 over DSP48A1s at
  speed grade -3, by the wire's length. The analysis now counts it, at -3 and at -2, and the wires' own delays, which had
  shared it, are corrected. On 58 designs kept out of the measurement the nets more than 0.1 ns under ISE's go from 4.0 % to 0.2 %. The
  periods of 42 designs are 1.35 % off ISE's on average (2.10 % before), from 3.7 % under to 3.8 % over (7.9 % under to 6.7 % over).
- **The critical connections routed again on faster LUT pins (#10332) count them too:** the search adds a column's delay at the step from
  one wire to the next, so the routes it picks change; nextpnr's own routing does not. The 44 examples and boards all meet their clocks, their
  periods 18.0 % shorter on average with that step: micro80-fpga's is 8.15 ns on the Nexys3, 7.43 on the Atlys and 8.83 on the Mimas V2.
  By ISE's trce, three of them (micro80-fpga on the Mimas V2 and the Nexys3, clock-fpga on the Atlys) are 2.1 to 2.5 % faster than by the routes picked before.
  Tests: s6-wire-columns, s6-faster-pins, s6-timing-flow.
