In short:

- Spartan-3E: a carry chain fed by a pin of a LUT that does not read it is timed with ISE's delay; a minimum period may be shorter.

In detail:

- **The carry's data input on a LUT pin (#11021):** when the LUT's equation does not read the pin (F1 or F2 for `CY0F`, G1 or G2 for
  `CY0G`), its way is the carry's alone, and it had the delay through the LUT. From ISE's reports: to COUT 0.953 ns from F (1.162
  before) and 0.888 from G (1.131), to YB 1.105 (1.314), to Y 1.523 (1.732, SLICEM). The SLICEM's from G and the SLICEL's to Y are
  estimates. A pin the LUT reads too keeps the delay through the LUT, G's on a SLICEL now 1.001, ISE's (1.131). To XB it is as it was:
  no report shows that case. The post-route simulation model has the same delays.
  Of 45 routings on the four boards' dies, 7 periods change: isqrt on the four, pong on the XC3S250E and the XC3S1200E, a block RAM test on the XC3S250E; the mean
  error against ISE's goes from +0.26 % to 0.00 %, its mean size from 1.50 to 1.38 %. pong on the XC3S250E gets worse, -0.5 to
  -2.0 %: this delay hid what its wires are short (#11024). nextpnr's own delays are as before. Tests: fpga-slice-delays,
  fpga-timing, sim-model-par.
