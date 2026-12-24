In detail:

- **Two of Try it's UI tests follow what it does now (#9969):** the "Run anyway?" test writes the build's record with the
  model that has a cell with no model, so that it is up to date, not made again before the run (#9827); the narrow screen's
  test expects the console's line on what the FPGA's engine leaves out (#5499).
