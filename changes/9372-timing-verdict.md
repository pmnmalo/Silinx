In short:

- **A PLL's clock that is too slow is no longer "all constraints met":** the timing report and the Design Summary judge the clock
  of a PLL or an oscillator against its own frequency, on the iCE40, ECP5, MachXO2 / MachXO3, Nexus and GateMate boards. When no
  clock has a constraint they say "No clock constraint", and on the 7-series a `create_clock` on a name the design does not have
  is a warning.

In detail:

- **nextpnr's families, the timing verdict (#9372):** a clock nextpnr derives keeps its constraint in the timing step, `open/timing.txt`
  and the Design Summary as in Place & Route's log (it was dropped, so a PLL's clock at 140 of 200 MHz was "all constraints met").
  A design with no clock constraint is "no clock constraint" (`report.timing.met` null), no longer "all constraints met".
- **7-series, a clock constraint that is lost (#9373):** nextpnr's 12 MHz default is no longer taken as the user's ("met, 12 MHz
  asked"): the clock has "no constraint"; a `create_clock` on a name that is no port of the design is a warning of Place & Route.
