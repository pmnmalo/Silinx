In short:

- **Spartan-6:** every minimum period, and every delay to and from a pad, now counts the clock's uncertainty as ISE does: 0.035 ns more in a period,
  0.025 at a pad.

In detail:

- **The clock's uncertainty in the Spartan-6's timing (#10699).** ISE's trce adds 0.035 ns to each path between registers (so twice to the
  period of a path between the clock's two edges) and 0.025 ns to an OFFSET IN or OUT, the same in 413 reports of the XC6SLX9, LX16 and LX45 at -3
  and -2; none to a component's own limit (a DSP48A1's least period) nor to a hold check. Silinx counted none. Over 141 designs routed the same, the
  median period goes from 0.3 % under ISE's to 0.2 % over, and OFFSET IN from 0.025 ns under on average to 0.000. The
  timing report has a line for it under each clock's path. The Spartan-3E has none, by ISE either.
  Tests: s6-clock-uncertainty, timing-paths.
