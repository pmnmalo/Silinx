In detail:

- **nextpnr's families, the timing verdict (#9372):** a clock nextpnr derives keeps its constraint in the timing step, `open/timing.txt`
  and the Design Summary as in Place & Route's log (it was dropped, so a PLL's clock at 140 of 200 MHz was "all constraints met").
  A design with no clock constraint is "no clock constraint" (`report.timing.met` null), no longer "all constraints met".
- **7-series, a clock constraint that is lost (#9373):** nextpnr's 12 MHz default is no longer taken as the user's ("met, 12 MHz
  asked"): the clock has "no constraint"; a `create_clock` on a name that is no port of the design is a warning of Place & Route.
- **src/nextpnr-timing.js (#9372):** `nextpnrClocks(r, lines, clockName, target)`, the report's clocks with the constraints nextpnr
  says it gives their nets (`constrainedNets(lines)`), `clockLine` and `clocksMet`, shared by the iCE40's, ECP5's, MachXO2's, Nexus's
  and GateMate's back ends; `askedClocks` is removed.
