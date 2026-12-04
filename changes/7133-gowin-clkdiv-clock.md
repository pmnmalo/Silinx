In short:

- **Gowin timing: a CLKDIV's clock checked:** the parallel clock of a serialiser or deserialiser, a CLKDIV's or
  CLKDIV2's output, is checked at its own frequency, no longer reported with no constraint.

In detail:

- **A Gowin CLKDIV's output derived from its input (#7133):** gowin-clocks.js writes a clock for each CLKDIV's CLKOUT,
  its HCLKIN's clock (the CST's through its input buffer, a PLL's, an oscillator's, another divider's, through a BUFG,
  a DHCEN or a DQCE) divided by DIV_MODE (2, 3.5, 4, 5, 8), and for each CLKDIV2's by 2; nextpnr-himbaechel-gowin
  derives none. On the GW1N and the GW5A.
