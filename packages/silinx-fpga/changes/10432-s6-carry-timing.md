In short:

- **Spartan-6:** the minimum period reported for a design with counters and adders is closer to ISE's: a carry's last step, into its
  flip-flop, was counted up to 0.2 ns short, so a constraint could be said met when it was not.

In detail:

- **The carry chain timed with ISE's delays on the Spartan-6 (#10432).** The carry into a flip-flop was 0.15 to 0.17 ns at speed
  grade -3; it is 0.21 to 0.34, by the stage and the slice's kind. The other ways through the chain (a LUT's input or a bypass to each stage's flip-flop, to
  the carry out, or out of the slice) have their own delays too, at speed grades -3 and -2, and so does the chain's first carry taken
  from AX, which was in no path. Three designs were kept out of the fit: their 469 delays through a chain are at most 0.007 ns under
  ISE's and 0.062 over, and their periods 0.1 % above ISE's, 0.8 % and 3.2 % under, the last by its wires. The design that showed the
  fault was 6.9 % under.
- nextpnr's routing step is given these delays, so the examples route otherwise: over 44 examples and boards, three placements each, 64
  periods are longer, 63 shorter and 5 the same (0.2 % longer on average, within chance). micro80-fpga's best of three is 9.41 ns on
  the Nexys3 (9.37 before), 9.42 on the Atlys (9.20), 10.66 on the EDGE Spartan 6 (10.90) and 10.69 on the Mimas V2 (10.84).
  Tests: s6-carry-timing, s6-sta.
